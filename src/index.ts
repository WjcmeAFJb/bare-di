/**
 * **bare-di** — a tiny, type-safe dependency-injection container.
 *
 * You describe an object graph by its *constituents* (a definition) plus a
 * *root class*, and the container wires it all together. Three lifetimes exist:
 *
 * - **singleton** — one instance per container; the default for top-level deps.
 * - **scoped** — one instance per {@link Container.createScope}; declared under `scoped`.
 * - **scope data** — plain values handed to `createScope`, injected as `scope`.
 *
 * {@link ref} injects a lazy, memoized accessor (`() => instance`) instead of the
 * instance itself — useful for deferring construction or breaking cycles.
 *
 * @example
 * ```ts
 * class Logger {}
 * class Service { constructor(readonly deps: { log: Logger }) {} }
 *
 * const container = new Container(Service, () => ({ log: Logger }));
 * const service = container.get(Service);
 * ```
 *
 * @packageDocumentation
 */

/** Any class constructor that produces a `T`. */
export type Ctor<T = unknown> = new (...args: any[]) => T;

/**
 * A lazy, memoized reference to a dependency.
 *
 * Created with {@link ref}; you never need to `new` it yourself.
 */
export class Ref<T> {
  readonly cls: Ctor<T>;
  constructor(cls: Ctor<T>) {
    this.cls = cls;
  }
}

/**
 * Mark a dependency as lazy. In the resolved deps it becomes a memoized
 * `() => T` that constructs the dependency on first call and caches it at the
 * same lifetime (singleton or scoped) as the slot it is declared in.
 *
 * @example
 * ```ts
 * new Container(Service, () => ({ db: ref(Database) }));
 * // service.deps.db() // -> Database, created on first call, same instance after
 * ```
 */
export const ref = <T>(cls: Ctor<T>): Ref<T> => new Ref(cls);

// --- definition shape (runtime view) ----------------------------------------

type Leaf = Ctor | Ref<unknown>;

/** A definition node: a class, a {@link Ref}, or a nested namespace of nodes. */
type Definition = { readonly [key: string]: Leaf | Definition };

// --- type-level wiring -------------------------------------------------------
// Derive the definition the factory must return from the root's constructor.

type EmptyObject = Record<never, never>;

/** The deps object a root constructor expects (its first constructor argument). */
type RootDeps<R extends Ctor> =
  ConstructorParameters<R> extends [infer D, ...unknown[]] ? D : EmptyObject;

/** The scope-data type a root expects, read from `deps.scope` (`{}` when absent). */
export type ScopeOf<R extends Ctor> =
  RootDeps<R> extends { scope: infer S } ? S : EmptyObject;

/** Map a single resolved dep value back to the definition node that yields it. */
type NodeFor<V> = V extends (...args: any[]) => infer R ? Ref<R> : Ctor<V>;

/**
 * The definition a factory must return for a given deps object: every key
 * except `scope` becomes a class or {@link Ref}, and `scoped` is mapped one
 * level deep into per-scope classes/refs.
 */
export type DefFor<Deps> =
  & { [K in keyof Deps as K extends "scope" | "scoped" ? never : K]: NodeFor<Deps[K]> }
  & (Deps extends { scoped: infer S } ? { scoped: { [K in keyof S]: NodeFor<S[K]> } } : unknown);

// --- container ---------------------------------------------------------------

const memo = <K, V>(cache: Map<K, V>, key: K, make: () => V): V => {
  if (!cache.has(key)) cache.set(key, make());
  return cache.get(key)!;
};

/**
 * A dependency-injection container built around a single `root` class.
 *
 * @example
 * ```ts
 * const container = new Container(App, () => ({ logger: Logger, db: ref(Db) }));
 * const app = container.get(App);          // same instance every time
 * const scope = container.createScope({ userId: "u1" });
 * const scopedApp = scope.get(App);        // a distinct instance for this scope
 * ```
 */
export class Container<R extends Ctor> {
  /** The root class the container builds. @internal */
  readonly root: R;
  /** Shared singleton cache, keyed by class. @internal */
  readonly singletons = new Map<Ctor, unknown>();

  private readonly factory: () => DefFor<RootDeps<R>>;
  /** Memoized definition — the factory is invoked at most once. */
  private definition?: Definition;
  /** The container's own implicit scope (used by {@link Container.get}). */
  private readonly base: Scope<R>;

  constructor(root: R, factory: () => DefFor<RootDeps<R>>) {
    this.root = root;
    this.factory = factory;
    this.base = new Scope(this, {} as ScopeOf<R>);
  }

  /** Lazily build (and cache) the definition. @internal */
  def(): Definition {
    return (this.definition ??= this.factory() as Definition);
  }

  /** Resolve (and cache) a class as a container-wide singleton. @internal */
  singleton<T>(cls: Ctor<T>): T {
    return memo(this.singletons, cls, () => new cls()) as T;
  }

  /** Resolve the root — or any class, as a singleton — at the container level. */
  get<T>(cls: Ctor<T>): T {
    return this.base.get(cls);
  }

  /** Create a child scope with its own per-scope instances and `scope` data. */
  createScope(scope: ScopeOf<R>): Scope<R> {
    return new Scope(this, scope);
  }
}

/**
 * A resolution scope. A {@link Container} owns an implicit base scope;
 * {@link Container.createScope} makes additional ones. Singletons are shared
 * with the container, while anything declared under `scoped` is constructed
 * fresh — once — per scope.
 */
export class Scope<R extends Ctor> {
  private readonly container: Container<R>;
  private readonly scopeData: ScopeOf<R>;
  private readonly scopedInstances = new Map<Ctor, unknown>();
  private readonly roots = new Map<Ctor, unknown>();

  constructor(container: Container<R>, scopeData: ScopeOf<R>) {
    this.container = container;
    this.scopeData = scopeData;
  }

  /** Resolve the root for this scope (memoized), or any other class as a singleton. */
  get<T>(cls: Ctor<T>): T {
    if (cls === (this.container.root as Ctor)) {
      return memo(this.roots, cls, () => this.build()) as T;
    }
    return this.container.singleton(cls);
  }

  /** Build the root instance: assemble its deps from the definition, then construct it. */
  private build(): InstanceType<R> {
    const def = this.container.def();
    const deps: Record<string, unknown> = { scope: this.scopeData };
    for (const key of Object.keys(def)) {
      if (key === "scope") continue;
      deps[key] = this.resolve(def[key], key === "scoped");
    }
    return new this.container.root(deps) as InstanceType<R>;
  }

  /** Turn a definition node into its runtime value at the requested lifetime. */
  private resolve(node: Leaf | Definition, scoped: boolean): unknown {
    if (node instanceof Ref) {
      const { cls } = node;
      return () => (scoped ? this.scoped(cls) : this.container.singleton(cls));
    }
    if (typeof node === "function") {
      return scoped ? this.scoped(node) : this.container.singleton(node);
    }
    const namespace: Record<string, unknown> = {};
    for (const key of Object.keys(node)) namespace[key] = this.resolve(node[key], scoped);
    return namespace;
  }

  /** Resolve (and cache) a class as a per-scope instance. */
  private scoped<T>(cls: Ctor<T>): T {
    return memo(this.scopedInstances, cls, () => new cls()) as T;
  }
}
