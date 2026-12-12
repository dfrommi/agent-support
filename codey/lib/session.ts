import fs from "node:fs";
import path from "node:path";
import type { LanguageAdapter } from "./adapter.ts";
import { CodeGraph } from "./graph.ts";
import type { Symbol } from "./model.ts";

/** Creates the language adapter for a root (e.g. `JavaAdapter.connect`). */
export type AdapterFactory = (root: string) => Promise<LanguageAdapter>;

interface CachedGraph {
	adapter: LanguageAdapter;
	graph: CodeGraph;
	files: string[];
	mtimes: Map<string, number>;
}

interface GraphSession {
	entry?: CachedGraph;
	/** Next scan, shared by callers until the scan begins. */
	queued?: Promise<CodeGraph>;
	tail: Promise<unknown>;
}

const sessions = new Map<string, GraphSession>();

function digest(files: string[]): Map<string, number> {
	const mtimes = new Map<string, number>();
	for (const f of files) {
		try {
			mtimes.set(f, fs.statSync(f).mtimeMs);
		} catch {
			// deleted mid-walk — a re-index will reconcile it
		}
	}
	return mtimes;
}

/**
 * Return a cached graph for `root`, re-indexing only added/changed files
 * through the *running* adapter and dropping removed ones. Usages are never
 * cached — they are always computed live via the adapter.
 */
export function getGraph(root: string, factory: AdapterFactory): Promise<CodeGraph> {
	const resolved = path.resolve(root);
	const session: GraphSession = sessions.get(resolved) ?? { tail: Promise.resolve() };
	sessions.set(resolved, session);
	if (session.queued) return session.queued;

	const scan = async () => {
		// Once we start reading the filesystem, a later caller may have already edited it.
		// Such callers share the next scan, never the older in-flight snapshot.
		session.queued = undefined;
		if (session.entry) await refresh(session.entry, resolved);
		else session.entry = await openGraph(resolved, factory);
		return session.entry.graph;
	};

	// Serialize adapter updates per project. A failed scan rejects its callers, not the queue.
	session.queued = session.tail.then(scan, scan);
	session.tail = session.queued;
	return session.queued;
}

async function openGraph(resolved: string, factory: AdapterFactory): Promise<CachedGraph> {
	const adapter = await factory(resolved);
	try {
		const files = await adapter.discoverSourceFiles(resolved);
		const mtimes = digest(files);
		const symbols = await adapter.indexSymbols(resolved, files);
		return { adapter, graph: new CodeGraph(symbols, files, adapter), files, mtimes };
	} catch (error) {
		await adapter.close().catch(() => {});
		throw error;
	}
}

async function refresh(cached: CachedGraph, resolved: string): Promise<void> {
	const files = await cached.adapter.discoverSourceFiles(resolved);
	const mtimes = digest(files);

	const added = files.filter((f) => !cached.mtimes.has(f));
	const changedFiles = files.filter((f) => cached.mtimes.has(f) && cached.mtimes.get(f) !== mtimes.get(f));
	const removed = new Set(cached.files.filter((f) => !mtimes.has(f)));

	if (added.length === 0 && changedFiles.length === 0 && removed.size === 0) {
		return;
	}

	// Re-index only what changed; drop stale/removed symbols and merge the fresh ones in.
	const stale = new Set([...changedFiles, ...removed]);
	const kept = cached.graph.symbols.filter((s) => !stale.has(s.file));

	let indexed: Symbol[] = [];
	if (added.length + changedFiles.length > 0) {
		indexed = await cached.adapter.indexSymbols(resolved, [...added, ...changedFiles]);
	}

	const graph = new CodeGraph([...kept, ...indexed], files, cached.adapter);
	cached.graph = graph;
	cached.files = files;
	cached.mtimes = mtimes;
}

/** Close and forget all cached graphs, including a warmup still opening an adapter. */
export async function resetGraphs(): Promise<void> {
	const previous = [...sessions.values()];
	sessions.clear();
	await Promise.all(previous.map(async session => {
		await session.tail.catch(() => {});
		await session.entry?.adapter.close().catch(() => {});
	}));
}
