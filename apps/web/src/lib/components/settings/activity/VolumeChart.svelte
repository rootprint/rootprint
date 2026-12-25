<script lang="ts">
	import { parseISO } from 'date-fns';

	import type { LatencyBuckets } from '#lib/api/activity.js';
	import UplotLinePanel from '#lib/components/ui/uplot/UplotLinePanel.svelte';
	import { formatCount } from '#lib/utils/format.js';
	import { windowToSpanMs, type Window } from '#lib/utils/time-range.js';

	type Props = { buckets: LatencyBuckets; window: Window };
	let { buckets, window }: Props = $props();

	const HOUR = 60 * 60;
	const bucketSec = $derived(window === '24h' ? HOUR : 24 * HOUR);

	/** Searches per hour or day, with the empty ones filled in so gaps in activity show. */
	const counts = $derived.by(() => {
		const floor = (sec: number) => Math.floor(sec / bucketSec) * bucketSec;
		const end = Date.now() / 1000;
		const out = new Map<number, number>();
		for (let t = floor(end - windowToSpanMs(window) / 1000); t <= end; t += bucketSec)
			out.set(t, 0);
		for (const b of buckets) {
			const t = floor(parseISO(b.t).getTime() / 1000);
			out.set(t, (out.get(t) ?? 0) + b.count);
		}
		return out;
	});
	const xs = $derived([...counts.keys()].toSorted((a, b) => a - b));
</script>

<UplotLinePanel
	title="Volume over time"
	{xs}
	xRange={[xs[0] - bucketSec / 2, xs[xs.length - 1] + bucketSec / 2]}
	series={[
		{
			key: 'searches',
			label: 'Searches',
			cssVar: 'var(--chart-3)',
			values: xs.map((t) => counts.get(t) ?? 0)
		}
	]}
	formatValue={formatCount}
	formatTooltip={(value) => value.toLocaleString()}
	height={288}
	bars
	showLegend={false}
/>
