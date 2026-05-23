import { Decoration, DecorationSet, EditorView, ViewPlugin, ViewUpdate, PluginSpec } from "@codemirror/view";
import { RangeSetBuilder, StateEffect } from "@codemirror/state";
import { diffChangedRanges } from "./diff-utils";

// 4 animation styles — matched to scenario
const SWEEP_CLASS = "cm-streaming-sweep";   // 新建文件：续写感
const INK_CLASS   = "cm-streaming-ink";     // 小改动 (<100 chars)：润色感
const TRACE_CLASS = "cm-streaming-trace";   // 中改动 (100-800 chars)：修改感
const FLIP_CLASS  = "cm-streaming-flip";    // 大改动 (>800 chars)：替换感

const MIN_INSERT_LENGTH = 20;
const MIN_CHUNK = 5;

/** Used only so update() skips re-triggering during stream-in dispatch. */
const streamInEffect = StateEffect.define<void>();

/** External trigger: stream in the entire document content (for newly created files). */
export const triggerAnimationEffect = StateEffect.define<void>();

/** Pick animation class based on total changed character count. */
function pickEditStyle(totalChanged: number): string {
	if (totalChanged < 100) return INK_CLASS;
	if (totalChanged < 800) return TRACE_CLASS;
	return FLIP_CLASS;
}

/** Delay per chunk for each edit style (ms). */
function editDelayPerChunk(style: string): number {
	if (style === INK_CLASS) return 60;
	if (style === TRACE_CLASS) return 50;
	return 50; // FLIP
}

// ─── Plugin ───

class StreamingPluginValue {
	decorations: DecorationSet = Decoration.none;
	private cleanupTimer: ReturnType<typeof setTimeout> | null = null;
	private view: EditorView;

	// Stream-in state (for newly created files)
	private isStreamingIn = false;

	constructor(view: EditorView) {
		this.view = view;
	}

	update(update: ViewUpdate): void {
		// ① User text input → clear decorations and bail.
		//    No need to run animation logic for user keystrokes.
		for (const tr of update.transactions) {
			if (
				tr.isUserEvent("input.type") ||
				tr.isUserEvent("delete.backward") ||
				tr.isUserEvent("delete.forward")
			) {
				if (this.decorations !== Decoration.none) {
					this.clearTimers();
					this.isStreamingIn = false;
					this.decorations = Decoration.none;
				}
				return;
			}
		}

		// ② Classify effects
		let hasTrigger = false;
		let hasStreamIn = false;

		for (const tr of update.transactions) {
			for (const e of tr.effects) {
				if (e.is(triggerAnimationEffect)) hasTrigger = true;
				if (e.is(streamInEffect)) hasStreamIn = true;
			}
		}

		// External trigger → defer stream-in (cannot dispatch inside update)
		if (hasTrigger) {
			setTimeout(() => this.startStreamIn(0), 0);
			return;
		}

		// Our own dispatch just to trigger re-render → skip
		if (hasStreamIn) return;

		// During stream-in, ignore everything
		if (this.isStreamingIn) return;

		// ③ Normal: detect large external edits and animate changed parts
		if (!update.transactions.length || !update.docChanged) return;

		let hasLargeChange = false;
		for (const tr of update.transactions) {
			if (
				tr.isUserEvent("input.type") ||
				tr.isUserEvent("delete.backward") ||
				tr.isUserEvent("delete.forward")
			) {
				continue;
			}
			let total = 0;
			tr.changes.iterChanges((_fA, _tA, _fB, _tB, ins) => {
				total += ins.length;
			});
			if (total >= MIN_INSERT_LENGTH) hasLargeChange = true;
		}

		if (!hasLargeChange) return;

		this.clearTimers();

		const changedRanges: { from: number; to: number }[] = [];

		for (const tr of update.transactions) {
			if (
				tr.isUserEvent("input.type") ||
				tr.isUserEvent("delete.backward") ||
				tr.isUserEvent("delete.forward")
			) {
				continue;
			}

			tr.changes.iterChanges((fromA, toA, fromB, toB, inserted) => {
				if (inserted.length === 0) return;

				const oldText = update.startState.doc.sliceString(fromA, toA);
				const newText = inserted.toString();

				const ranges = diffChangedRanges(oldText, newText, fromB);
				changedRanges.push(...ranges);
			});
		}

		if (changedRanges.length === 0) return;

		changedRanges.sort((a, b) => a.from - b.from);
		const merged: { from: number; to: number }[] = [changedRanges[0]];
		for (let idx = 1; idx < changedRanges.length; idx++) {
			const last = merged[merged.length - 1];
			if (changedRanges[idx].from <= last.to) {
				last.to = Math.max(last.to, changedRanges[idx].to);
			} else {
				merged.push({ ...changedRanges[idx] });
			}
		}

		// Split into chunks with a hard cap on decoration count
		const maxDecorations = 120;
		let chunkSize = MIN_CHUNK;
		let chunks: { from: number; to: number }[] = [];
		for (const range of merged) {
			let pos = range.from;
			while (pos < range.to) {
				const end = Math.min(pos + chunkSize, range.to);
				chunks.push({ from: pos, to: end });
				pos = end;
			}
		}
		if (chunks.length === 0) return;

		// If too many chunks, rebuild with larger chunk size to stay within cap
		if (chunks.length > maxDecorations) {
			const totalRangeLen = chunks.reduce((sum, c) => sum + (c.to - c.from), 0);
			chunkSize = Math.ceil(totalRangeLen / maxDecorations);
			chunks = [];
			for (const range of merged) {
				let pos = range.from;
				while (pos < range.to) {
					const end = Math.min(pos + chunkSize, range.to);
					chunks.push({ from: pos, to: end });
					pos = end;
				}
			}
		}

		// Pick animation style based on change size
		const totalChanged = chunks.reduce((sum, c) => sum + (c.to - c.from), 0);
		const animClass = pickEditStyle(totalChanged);
		const delayMs = editDelayPerChunk(animClass);

		// Build decorations with staggered animation-delay
		const builder = new RangeSetBuilder<Decoration>();
		for (let i = 0; i < chunks.length; i++) {
			const delay = Math.round(i * delayMs);
			builder.add(chunks[i].from, chunks[i].to, Decoration.mark({
				class: animClass,
				attributes: { style: `animation-delay:${delay}ms` },
			}));
		}
		this.decorations = builder.finish();

		// Schedule cleanup — clear decorations after animation ends.
		// Cap at 10s max to prevent decorations from lingering on huge documents.
		const totalMs = Math.min(
			Math.round(chunks.length * delayMs) + 1200,
			10000
		);
		this.cleanupTimer = setTimeout(() => {
			this.decorations = Decoration.none;
		}, totalMs);
	}

	// ─── Stream-in for new files: Sweep (续写感) ───

	private startStreamIn(retryCount: number): void {
		const doc = this.view.state.doc;
		if (doc.length === 0) {
			// Content not loaded yet — retry up to 10 times
			if (retryCount < 10) {
				setTimeout(() => this.startStreamIn(retryCount + 1), 100);
			}
			return;
		}

		this.clearTimers();
		this.isStreamingIn = true;

		const fullLength = doc.length;

		// Fewer, larger chunks to keep DOM lightweight (max 120 decorations)
		const maxDecorations = 120;
		const chunkSize = Math.max(20, Math.ceil(fullLength / maxDecorations));
		const numChunks = Math.ceil(fullLength / chunkSize);

		// Two-phase: first screen flows in, rest catches up instantly
		const firstScreenChunks = Math.min(
			Math.ceil(2000 / chunkSize), // ~first viewport
			numChunks
		);
		const phase1Delay = 25;   // 25ms — smooth sweep
		const phase2Delay = 2;    // 2ms — near instant
		const phase1End = Math.round(firstScreenChunks * phase1Delay);

		// Build decorations with staggered animation-delay
		const builder = new RangeSetBuilder<Decoration>();
		for (let i = 0; i < numChunks; i++) {
			const from = i * chunkSize;
			const to = Math.min(from + chunkSize, fullLength);
			let delay: number;
			if (i < firstScreenChunks) {
				delay = Math.round(i * phase1Delay);
			} else {
				delay = phase1End + Math.round((i - firstScreenChunks) * phase2Delay);
			}
			builder.add(from, to, Decoration.mark({
				class: SWEEP_CLASS,
				attributes: { style: `animation-delay:${delay}ms` },
			}));
		}
		this.decorations = builder.finish();

		// Dispatch to trigger CM6 re-render
		this.safeDispatch([streamInEffect.of(undefined)]);

		// Schedule cleanup — clear decorations after animation ends
		const lastDelay = numChunks <= firstScreenChunks
			? Math.round((numChunks - 1) * phase1Delay)
			: phase1End + Math.round((numChunks - 1 - firstScreenChunks) * phase2Delay);
		const totalMs = lastDelay + 800;
		this.cleanupTimer = setTimeout(() => {
			this.isStreamingIn = false;
			this.decorations = Decoration.none;
		}, totalMs);
	}

	private clearTimers(): void {
		if (this.cleanupTimer) clearTimeout(this.cleanupTimer);
		this.cleanupTimer = null;
	}

	private isDestroyed = false;

	destroy(): void {
		this.isDestroyed = true;
		this.clearTimers();
	}

	private safeDispatch(effects: StateEffect<unknown>[]): void {
		if (this.isDestroyed) return;
		try {
			this.view.dispatch({ effects });
		} catch {
			// Editor view or document may have changed asynchronously
		}
	}
}

const spec: PluginSpec<StreamingPluginValue> = {
	decorations: (v) => v.decorations,
};

export const streamingExtension = ViewPlugin.fromClass(StreamingPluginValue, spec);
