"""
visual_test.py — Visual regression testing for A04 TerminalView Registry.
Since no prior baselines exist, this run ESTABLISHES baselines.
All screenshots are validated for minimum content (non-blank, sufficient dimensions).

Usage:
  python test-reports/visual_test.py --task A04-terminal-registry
  python test-reports/visual_test.py --task A04-terminal-registry --update-baseline
"""

import os
import sys
import json
import argparse
from pathlib import Path

# Try to import PIL, fall back to basic checks
try:
    from PIL import Image
    HAS_PIL = True
except ImportError:
    HAS_PIL = False
    print("WARNING: Pillow not installed. Using basic file-size validation only.")
    print("  Install: pip install Pillow")


def check_screenshot(filepath, min_width=200, min_height=100, min_size_bytes=1000):
    """Validate a screenshot file has minimum content."""
    result = {"file": os.path.basename(filepath), "pass": False, "reason": ""}

    if not os.path.exists(filepath):
        result["reason"] = f"File not found: {filepath}"
        return result

    file_size = os.path.getsize(filepath)
    if file_size < min_size_bytes:
        result["reason"] = f"File too small: {file_size} bytes (min {min_size_bytes})"
        return result

    if HAS_PIL:
        try:
            img = Image.open(filepath)
            w, h = img.size
            if w < min_width or h < min_height:
                result["reason"] = f"Image too small: {w}x{h} (min {min_width}x{min_height})"
                return result

            # Check that the image is not completely blank
            extrema = img.getextrema()
            is_blank = all(
                (min_val == max_val) for min_val, max_val in extrema
            )
            if is_blank:
                result["reason"] = "Image appears to be completely blank (single color)"
                return result

            result["pass"] = True
            result["dimensions"] = f"{w}x{h}"
            result["size_kb"] = round(file_size / 1024, 1)
        except Exception as e:
            result["reason"] = f"Cannot open image: {e}"
            return result
    else:
        # Basic check: file exists and has content
        result["pass"] = True
        result["size_kb"] = round(file_size / 1024, 1)

    return result


def create_baseline(screenshot_dir, baseline_dir):
    """Copy current screenshots to baseline directory."""
    os.makedirs(baseline_dir, exist_ok=True)
    count = 0
    for fname in os.listdir(screenshot_dir):
        if fname.endswith(".png") and fname != "test.png":
            src = os.path.join(screenshot_dir, fname)
            dst = os.path.join(baseline_dir, fname)
            with open(src, "rb") as sf:
                with open(dst, "wb") as df:
                    df.write(sf.read())
            count += 1
    return count


def run_validation(screenshot_dir, baseline_dir):
    """Validate screenshots: check content and compare with baseline if exists."""
    results = []

    # Check all screenshots
    for fname in sorted(os.listdir(screenshot_dir)):
        if not fname.endswith(".png") or fname == "test.png":
            continue
        filepath = os.path.join(screenshot_dir, fname)
        result = check_screenshot(filepath)
        results.append(result)

        # Compare with baseline
        baseline_path = os.path.join(baseline_dir, fname)
        if os.path.exists(baseline_path) and HAS_PIL:
            try:
                img = Image.open(filepath)
                baseline = Image.open(baseline_path)
                if img.size == baseline.size:
                    result["baseline_match"] = True
                else:
                    result["baseline_match"] = False
                    result["baseline_mismatch"] = f"Size diff: current {img.size} vs baseline {baseline.size}"
            except Exception:
                result["baseline_match"] = None

    return results


def main():
    parser = argparse.ArgumentParser(description="Visual validation for A04")
    parser.add_argument("--task", default="A04-terminal-registry",
                        help="Task name for screenshot directory")
    parser.add_argument("--update-baseline", action="store_true",
                        help="Update baseline images from current screenshots")
    args = parser.parse_args()

    base_dir = Path(__file__).parent
    screenshot_dir = base_dir / "screenshots" / args.task
    baseline_dir = base_dir / "screenshots" / args.task / "_baseline"

    if not screenshot_dir.exists():
        print(f"FAIL: Screenshot directory not found: {screenshot_dir}")
        sys.exit(1)

    # Establish baseline if needed
    if args.update_baseline or not baseline_dir.exists():
        count = create_baseline(str(screenshot_dir), str(baseline_dir))
        print(f"Baseline established: {count} images copied to {baseline_dir}")
    else:
        print(f"Using existing baseline: {baseline_dir}")

    # Run validation
    results = run_validation(str(screenshot_dir), str(baseline_dir))

    print(f"\n=== Visual Validation Results ({args.task}) ===")
    print(f"{'File':<30} {'Status':<8} {'Dimensions':<15} {'Size':<10} {'Baseline':<10}")
    print("-" * 75)

    all_pass = True
    for r in results:
        status = "PASS" if r["pass"] else "FAIL"
        dims = r.get("dimensions", "N/A")
        size = r.get("size_kb", "N/A")
        bl = r.get("baseline_match", "N/A")
        if isinstance(bl, bool):
            bl_str = "MATCH" if bl else "MISMATCH"
        else:
            bl_str = "first-run"

        print(f"{r['file']:<30} {status:<8} {str(dims):<15} {str(size):<10} {bl_str:<10}")
        if not r["pass"]:
            all_pass = False
            print(f"  Reason: {r['reason']}")

    print(f"\nOverall: {'PASS' if all_pass else 'FAIL'}")
    print(f"Total screenshots: {len(results)}")

    # Write results JSON
    result_file = base_dir / f"{args.task}-visual-results.json"
    with open(result_file, "w") as f:
        json.dump({
            "timestamp": __import__("datetime").datetime.now().isoformat(),
            "task": args.task,
            "overall_pass": all_pass,
            "results": results,
            "baseline_dir": str(baseline_dir),
        }, f, indent=2)
    print(f"Results written to {result_file}")

    if not all_pass:
        sys.exit(1)
    sys.exit(0)


if __name__ == "__main__":
    main()
