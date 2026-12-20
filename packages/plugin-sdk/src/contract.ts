export interface PluginLogger {
  info(message: string, fields?: Record<string, unknown>): void;
  warn(message: string, fields?: Record<string, unknown>): void;
  error(message: string, fields?: Record<string, unknown>): void;
}

/** Case-insensitive "contains" search over a few of the plugin's own fields. No raw database filters are exposed. */
export interface SearchOptions {
  text: string;
  fields: string[];
}

export interface FindOptions {
  sort?: Record<string, 1 | -1>;
  limit?: number;
  skip?: number;
  search?: SearchOptions;
}

export interface StorageHandle {
  insertOne(collection: string, doc: Record<string, unknown>): Promise<void>;
  find(collection: string, options?: FindOptions): Promise<Record<string, unknown>[]>;
  count(collection: string, options?: { search?: SearchOptions }): Promise<number>;
  findOne(collection: string, id: string): Promise<Record<string, unknown> | null>;
  /** Sets fields on the document with this `_id`. Returns false when there is no such document. */
  updateOne(collection: string, id: string, patch: Record<string, unknown>): Promise<boolean>;
  /** Deletes the document with this `_id`. Returns false when there is no such document. */
  deleteOne(collection: string, id: string): Promise<boolean>;
}

export type EventHandler = (payload: unknown) => Promise<void>;

export interface PluginEvents {
  publish(name: string, payload: unknown): Promise<void>;
  subscribe(name: string, handler: EventHandler): void;
}

export interface PluginRequest {
  params: Record<string, string>;
  query: Record<string, string>;
  body: unknown;
  requestId: string;
}

export interface PluginResponse {
  status?: number;
  body: unknown;
}

/** Optional text for the API docs (Swagger). */
export interface RouteDocs {
  summary: string;
  /** Query parameter names, for list routes. */
  query?: string[];
  /** Example request body. */
  body?: Record<string, unknown>;
}

export interface RouteDefinition {
  method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** Relative to /api/plugins/:id, for example "/notes" or "/notes/:id". */
  path: string;
  docs?: RouteDocs;
  handler(req: PluginRequest): Promise<PluginResponse>;
}

/** The facade a plugin receives. Nothing else from the host is exposed. */
export interface PluginContext {
  readonly pluginId: string;
  readonly logger: PluginLogger;
  readonly storage: StorageHandle;
  readonly events: PluginEvents;
  registerRoute(route: RouteDefinition): void;
  readonly config: Readonly<Record<string, string>>;
}

export interface PluginContract {
  onActivate(ctx: PluginContext): Promise<void>;
  onDeactivate(): Promise<void>;
}

/** Frontend contract */
export interface ScopedHttp {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
  put<T>(path: string, body: unknown): Promise<T>;
  delete<T>(path: string): Promise<T>;
}

export interface HostApi {
  readonly pluginId: string;
  readonly http: ScopedHttp;
  notify(message: string, level: 'info' | 'error'): void;
  /** Tell the host the plugin UI crashed. The host shows its failure card and offers a retry. */
  reportError(error: unknown): void;
  /** Ask the host to open this plugin's own page. A plugin cannot navigate anywhere else. */
  openPlugin(): void;
}

export interface PluginUiModule {
  mount(container: HTMLElement, hostApi: HostApi): void;
  unmount(container: HTMLElement): void;
  /** Optional small card the host shows on the dashboard. */
  mountWidget?(container: HTMLElement, hostApi: HostApi): void;
  unmountWidget?(container: HTMLElement): void;
}
