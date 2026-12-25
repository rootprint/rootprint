<script lang="ts">
	import ActivityPanel from '#lib/components/settings/activity/ActivityPanel.svelte';
	import PageHeader from '#lib/components/ui/PageHeader.svelte';
	import { setSearchParam } from '#lib/components/settings/search-params.js';

	let { data } = $props();
</script>

<div class="settings-page">
	<PageHeader title="Search activity" description="Search latency, volume, and per-actor usage." />

	<div class="mt-8">
		<ActivityPanel
			window={data.window}
			summary={data.summary}
			latency={data.latency}
			actors={data.topActors}
			onSetParam={setSearchParam}
		/>
	</div>
</div>
