type SpanPage<Row> = { rows: Row[] } & ({ total: number | null } | { hasMore: boolean });

type Options<Row> = {
	pageSize: number;
	maxOffset: number;
	fetchPage: (page: {
		limit: number;
		offset: number;
		signal: AbortSignal;
	}) => Promise<SpanPage<Row>>;
};

export class SpanPages<Row extends { traceId: string; spanId: string }> {
	rows = $state.raw<Row[]>([]);
	loading = $state(true);
	failure = $state<unknown>(null);
	atEnd = $state(false);
	#offset = $state(0);
	hasLoadedPage = $derived(this.#offset > 0);

	#options: Options<Row>;
	#inflight: AbortController | null = null;
	#seen = new Set<string>();
	#total = 0;

	constructor(options: Options<Row>) {
		this.#options = options;
		$effect(() => {
			// $effect tracks filters and sort only if fetchPage reads them before #load or fetchPage awaits.
			this.#offset = 0;
			void this.#load(0);
			return () => this.#inflight?.abort();
		});
	}

	// Only a successful page advances the offset, so retry always repeats the failed page.
	loadPage = () => void this.#load(this.#offset);

	async #load(offset: number) {
		const { fetchPage, pageSize, maxOffset } = this.#options;
		this.loading = true;
		this.failure = null;
		this.#inflight?.abort();
		const controller = new AbortController();
		this.#inflight = controller;
		const { signal } = controller;

		try {
			const result = await fetchPage({ limit: pageSize, offset, signal });
			if (signal.aborted) return;

			// Timestamp ties can repeat a span across offset pages. Advance by the full page size.
			if (offset === 0) this.#seen.clear();
			const fresh = result.rows.filter((row) => {
				const key = row.traceId + row.spanId;
				if (this.#seen.has(key)) return false;
				this.#seen.add(key);
				return true;
			});
			this.rows = offset === 0 ? fresh : [...this.rows, ...fresh];
			this.#offset = offset + pageSize;

			// The explorer reports a total on page 0 only. Service errors report hasMore on every page.
			if ('total' in result && result.total !== null) this.#total = result.total;
			this.atEnd =
				this.#offset > maxOffset ||
				('hasMore' in result ? !result.hasMore : this.#offset >= this.#total);
		} catch (error) {
			if (!signal.aborted) this.failure = error;
		} finally {
			if (!signal.aborted) this.loading = false;
		}
	}
}
