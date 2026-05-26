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

const SWEEP_ANIM_MS = 500;   // matches CSS animation-duration for sweep
const SWEEP_CLEANUP_MS = SWEEP_ANIM_MS + 100;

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

	// Viewport-based sweep state (for new files)
	private sweepPlan: { from: number; to: number }[] = [];
	private sweepSeen = new Set<number>();
	private activeDecorChunks = new Set<number>();
	private sweepTimeout: ReturnType<typeof setTimeout> | null = null;

	constructor(view: EditorView) {
		this.view = view;
	}

	update(update: ViewUpdate): void {
		// ① User text input → clear decorations and sweep state.
		for (const tr of update.transactions) {
			if (
				tr.isUserEvent("input.type") ||
				tr.isUserEvent("delete.backward") ||
				tr.isUserEvent("delete.forward")
			) {
				if (this.decorations !== Decoration.none || this.sweepPlan.length > 0) {
					this.clearAll();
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

		// ③ Viewport changed during sweep → decorate newly visible chunks
		if (this.sweepPlan.length > 0 && update.viewportChanged) {
			this.applySweepToViewport();
			return;
		}

		// During sweep, ignore other doc changes
		if (this.sweepPlan.length > 0) return;

		// ④ Normal: detect large external edits and animate changed parts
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

	// ─── Viewport-based Sweep for new files ───

	private startStreamIn(retryCount: number): void {
		const doc = this.view.state.doc;
		if (doc.length === 0) {
			if (retryCount < 10) {
				setTimeout(() => this.startStreamIn(retryCount + 1), 100);
			}
			return;
		}

		this.clearAll();

		const fullLength = doc.length;
		const maxDecorations = 120;
		const chunkSize = Math.max(20, Math.ceil(fullLength / maxDecorations));
		const numChunks = Math.ceil(fullLength / chunkSize);

		// Build plan — all chunks, only decorate when in viewport
		this.sweepPlan = [];
		for (let i = 0; i < numChunks; i++) {
			this.sweepPlan.push({
				from: i * chunkSize,
				to: Math.min((i + 1) * chunkSize, fullLength),
			});
		}
		this.sweepSeen.clear();
		this.activeDecorChunks.clear();

		// Apply to current viewport immediately
		this.applySweepToViewport();

		// Global safety timeout — clean up after 30s even if not all scrolled
		this.sweepTimeout = setTimeout(() => this.finishSweep(), 30_000);
	}

	private applySweepToViewport(): void {
		if (this.sweepPlan.length === 0) return;

		const viewport = this.view.viewport;
		const docLen = this.view.state.doc.length;
		// Small buffer above, larger below for scroll-down momentum
		const visibleFrom = Math.max(0, viewport.from - 200);
		const visibleTo = Math.min(docLen, viewport.to + 600);

		const newChunks: number[] = [];
		for (let i = 0; i < this.sweepPlan.length; i++) {
			if (this.sweepSeen.has(i)) continue;
			const chunk = this.sweepPlan[i];
			if (chunk.to >= visibleFrom && chunk.from <= visibleTo) {
				this.sweepSeen.add(i);
				this.activeDecorChunks.add(i);
				newChunks.push(i);
			}
		}

		if (newChunks.length === 0) {
			if (this.activeDecorChunks.size === 0 && this.sweepSeen.size >= this.sweepPlan.length) {
				this.finishSweep();
			}
			return;
		}

		this.rebuildSweepDecorations();

		// Schedule cleanup for this batch of new chunks
		const batchIndices = [...newChunks];
		setTimeout(() => {
			for (const i of batchIndices) {
				this.activeDecorChunks.delete(i);
			}
			if (this.activeDecorChunks.size === 0 && this.sweepSeen.size >= this.sweepPlan.length) {
				this.finishSweep();
			} else if (this.activeDecorChunks.size === 0) {
				// All active decorations done but some chunks never seen — clear decorations
				this.decorations = Decoration.none;
				// Trigger re-render to remove decoration DOM
				this.safeDispatch([streamInEffect.of(undefined)]);
			} else {
				this.rebuildSweepDecorations();
			}
		}, SWEEP_CLEANUP_MS);
	}

	private rebuildSweepDecorations(): void {
		const builder = new RangeSetBuilder<Decoration>();
		for (const i of this.activeDecorChunks) {
			const chunk = this.sweepPlan[i];
			builder.add(chunk.from, chunk.to, Decoration.mark({
				class: SWEEP_CLASS,
			}));
		}
		this.decorations = builder.finish();
		this.safeDispatch([streamInEffect.of(undefined)]);
	}

	private finishSweep(): void {
		if (this.sweepTimeout) clearTimeout(this.sweepTimeout);
		this.sweepTimeout = null;
		this.sweepPlan = [];
		this.sweepSeen.clear();
		this.activeDecorChunks.clear();
		this.decorations = Decoration.none;
	}

	// ─── Lifecycle ───

	private clearTimers(): void {
		if (this.cleanupTimer) clearTimeout(this.cleanupTimer);
		this.cleanupTimer = null;
	}

	private clearAll(): void {
		this.clearTimers();
		if (this.sweepTimeout) clearTimeout(this.sweepTimeout);
		this.sweepTimeout = null;
		this.sweepPlan = [];
		this.sweepSeen.clear();
		this.activeDecorChunks.clear();
		this.decorations = Decoration.none;
	}

	private isDestroyed = false;

	destroy(): void {
		this.isDestroyed = true;
		this.clearAll();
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
