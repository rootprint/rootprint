import { goto } from '$app/navigation';
import { page } from '$app/state';

export function setSearchParam(key: string, val: string): void {
	const url = new URL(page.url.href);
	if (key !== 'offset') url.searchParams.delete('offset');
	url.searchParams.set(key, val);
	goto(url, { reset: false });
}

export function parseOffset(url: URL): number {
	const raw = Number(url.searchParams.get('offset'));
	return Number.isInteger(raw) && raw >= 0 ? raw : 0;
}
