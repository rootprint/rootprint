<script lang="ts">
	import type { Snippet } from 'svelte';

	/** Without a `color` the swatch is blank but keeps its space, so a total lines up with its series. */
	let { color, value, children }: { color?: string; value: string; children: Snippet } = $props();
</script>

<div class="flex items-center gap-2 leading-none">
	<div class="size-2.5 shrink-0 rounded-[2px]" style:background-color={color}></div>
	<div class="flex flex-1 items-center justify-between gap-4">
		{@render children()}
		<span class="text-base-content font-mono font-medium tabular-nums">{value}</span>
	</div>
</div>
