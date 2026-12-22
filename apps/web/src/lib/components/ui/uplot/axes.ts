import type uPlotLib from 'uplot';

import { baseContentAt } from '#lib/utils/chart-colors.js';
import { formatTickDate } from '#lib/utils/time.js';

type ValueAxis = Pick<uPlotLib.Axis, 'size' | 'gap'> & { format: (value: number) => string };

/** Time axis along the bottom, value axis with grid lines on the right. */
export function timeValueAxes(spanMs: number, { format, ...layout }: ValueAxis): uPlotLib.Axis[] {
	const stroke = baseContentAt(0.65);
	return [
		{
			stroke,
			grid: { show: false },
			ticks: { show: false },
			gap: 4,
			size: 28,
			space: 80,
			values: (_u, splits, _axis, _space, incr) =>
				splits.map((s) => formatTickDate(s * 1000, spanMs, incr * 1000))
		},
		{
			side: 1,
			stroke,
			grid: { show: true, stroke: baseContentAt(0.1), width: 0.8 },
			ticks: { show: false },
			values: (_u, splits) => splits.map((v) => format(v)),
			...layout
		}
	];
}
