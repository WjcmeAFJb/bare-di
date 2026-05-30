# bare-di

A **bare-bones, type-safe dependency-injection container** for TypeScript — about 120 lines, zero runtime dependencies.

You describe an object graph by its *constituents* (a plain definition object) plus a *root class*, and `bare-di` wires the whole tree together. Three lifetimes are supported, NestJS-style:

- **singleton** — one instance per container (the default),
- **scoped** — one instance per scope (think request scope),
- **scope data** — plain values you hand to each scope.

No decorators, no `reflect-metadata`, no string tokens, no global registry. Just a typed object that mirrors your root's dependencies.

- 📦 **Tiny & dependency-free** — a single file you can read end-to-end in a minute.
- 🔒 **Type-safe** — the definition is checked against your root constructor's deps, and `createScope` is checked against its `scope` field.
- ♻️ **Lazy `ref`s** — inject `() => T` to defer construction or break cycles.
- 🧪 **Tested** — full vitest suite, typechecked with [tsgo](https://github.com/microsoft/typescript-go), linted with [oxlint](https://oxc.rs/).

> 📚 **Docs site:** <https://WjcmeAFJb.github.io/bare-di/>

---

## Install

`bare-di` ships as a tarball attached to each GitHub release, ready for `pnpm`:

```sh
pnpm add https://github.com/WjcmeAFJb/bare-di/releases/download/v0.1.0/bare-di-0.1.0.tgz
```

`npm` and `yarn` understand the same URL. Pin to a release tag (`v0.1.0`) for reproducible installs. The package is ESM-only and ships `.d.ts` types.

---

## Quick start

```ts
import { Container, ref } from "bare-di";

class Bar {
  val = 5;
  hello() {
    console.log("Hello! " + this.val);
  }
}

interface FooDeps {
  bar: Bar; // singleton, eagerly wired
  dep2: () => Bar; // lazy ref — call it to get the instance
  scoped: { dep3: Bar }; // a fresh Bar per scope
  scope: { userId: string }; // data supplied when the scope is created
}

class Foo {
  constructor(private deps: FooDeps) {}
  hello() {
    this.deps.bar.hello();
    console.log("Current user:", this.deps.scope.userId);
    console.log("Scoped dep val:", this.deps.scoped.dep3.val);
  }
}

// The factory returns the *definition* — a mirror of FooDeps with classes/refs.
const container = new Container(Foo, () => ({
  bar: Bar,
  dep2: ref(Bar),
  scoped: { dep3: Bar },
}));

const foo = container.get(Foo);
const foo2 = container.get(Foo);
console.assert(foo === foo2); // the root is a singleton per container

const scope = container.createScope({ userId: "testid" });
const scopedFoo = scope.get(Foo);
const scopedFoo2 = scope.get(Foo);
console.assert(scopedFoo === scopedFoo2); // singleton within the scope
console.assert(scopedFoo !== foo); // but distinct from the container's root

scopedFoo.hello();
// Hello! 5
// Current user: testid
// Scoped dep val: 5
```

---

## Core concepts

### Root + definition

A container is created from two things:

```ts
new Container(RootClass, () => definition);
```

- **`RootClass`** is the entry point of your object graph. `container.get(RootClass)` returns it.
- **`definition`** is a plain object whose shape mirrors the root's constructor deps. Each value is either a **class** (a singleton dependency) or a **`ref(Class)`** (a lazy one). The factory is invoked at most once and the result is memoized.

The definition is wrapped in a factory (`() => ({ ... })`) so it is evaluated lazily, after the container is built.

### Lifetimes

| Where it's declared        | Lifetime  | Cached…              | Same instance across scopes? |
| -------------------------- | --------- | -------------------- | ---------------------------- |
| top-level key (`bar`)      | singleton | per container        | ✅ yes                       |
| under `scoped` (`dep3`)    | scoped    | per scope            | ❌ one per scope             |
| under `scope` (`userId`)   | data      | — (you provide it)   | ❌ one per scope             |

A **singleton** is created once per `Container` and shared everywhere — including across every scope. A **scoped** dependency is created once per `createScope(...)` call, so two scopes get two different instances. **Scope data** is whatever object you pass to `createScope`; it's injected verbatim as `deps.scope`.

The same class can appear in more than one lifetime — `Bar` is both a singleton (`bar`) and scoped (`scoped.dep3`) above — and you'll get independent instances for each, keyed by class within each cache.

### `ref` — lazy dependencies

`ref(Class)` injects a **memoized accessor** `() => instance` instead of the instance itself:

```ts
new Container(Foo, () => ({ dep2: ref(Bar) }));
// foo.deps.dep2()  ->  the Bar, constructed on first call
// foo.deps.dep2() === foo.deps.dep2()  ->  true (memoized)
```

The reference is memoized at the same lifetime as where it's declared (singleton at the top level, scoped under `scoped`). Use it to **defer** expensive construction, or to **break a construction cycle** where two dependencies need each other.

---

## How resolution works

The mental model is small:

1. `container.get(Root)` (or `scope.get(Root)`) builds the root once, memoizing it on the container (or scope).
2. To build the root, `bare-di` walks the definition and assembles the deps object:
   - a **class** at the top level → the container's singleton for that class (created on demand, cached by class);
   - a **class** under `scoped` → this scope's instance for that class;
   - a **`ref(Class)`** → a `() => …` that resolves the same way, lazily;
   - the **`scope`** key → the data you passed to `createScope`.
3. The assembled object is handed to `new Root(deps)`.

Singletons live on the `Container` and are shared by the container's implicit base scope and every child scope. Scoped instances and built roots live on each `Scope`.

---

## API

### `new Container(root, factory)`

Creates a container around `root`. `factory` returns the definition; its type is derived from `root`'s constructor argument, so TypeScript will flag a missing or mis-typed dependency.

### `container.get(Class)`

Resolves `Class` at the container level. For the root class this builds (and memoizes) the root with `scope` data of `{}`. For any other class it returns that class's container **singleton** — handy for grabbing a shared dependency directly.

### `container.createScope(scopeData)`

Creates a `Scope`. `scopeData` is type-checked against the root's `deps.scope`. Singletons are shared with the container; scoped dependencies are fresh.

### `scope.get(Class)`

Like `container.get`, but builds the root for *this* scope (memoized per scope) with *this* scope's data, and resolves `scoped` dependencies against this scope.

### `ref(Class)`

Marks a dependency as a lazy, memoized `() => Class`. See [above](#ref--lazy-dependencies).

### Exported types

| Type            | Purpose                                                                  |
| --------------- | ------------------------------------------------------------------------ |
| `Container<R>`  | The container class.                                                     |
| `Scope<R>`      | A resolution scope (returned by `createScope`).                          |
| `Ref<T>`        | The marker produced by `ref` — you rarely name it directly.             |
| `Ctor<T>`       | `new (...args: any[]) => T`, any class constructor producing a `T`.      |
| `DefFor<Deps>`  | The definition shape required for a given deps object.                   |
| `ScopeOf<R>`    | The scope-data type a root expects (its `deps.scope`).                   |

---

## Type safety

The factory's return type is computed from the root constructor's first parameter, so the compiler keeps the definition honest:

```ts
new Container(Foo, () => ({
  bar: Bar,
  dep2: ref(Bar),
  // scoped: { dep3: Bar },   // ❌ error: property 'scoped' is missing
}));

container.createScope({}); // ❌ error: property 'userId' is missing
container.createScope({ userId: "ok" }); // ✅
```

A dep typed as `T` must be provided as a class (`Ctor<T>`); a dep typed as `() => T` must be provided as a `ref`. Get it wrong and you get a compile error at the offending key.

---

## Limitations (by design)

`bare-di` keeps the surface tiny. Know these trade-offs:

- **Leaf classes are constructed with `new Class()`** (no arguments). Only the *root* receives an injected deps object. Compose deeper graphs by making the inner class a root of its own container, or by injecting what it needs via the root.
- **A dependency typed as a function** (`() => T`) is always interpreted as a `ref`. If you genuinely want to inject a callback value, wrap it in a small holder class.
- **The typed surface** models top-level dependencies, a single `scoped` namespace, and `scope`. Deeper nesting works at runtime but isn't type-checked.
- **No async providers, lifecycle hooks, or disposal.** It's a constructor wiring tool, not a framework.

If you need those, reach for [tsyringe](https://github.com/microsoft/tsyringe), [InversifyJS](https://inversify.io/), or NestJS. If you want something you can read in one sitting, you're in the right place.

---

## Development

```sh
pnpm install
pnpm test          # vitest
pnpm typecheck     # tsgo (TypeScript-Go), no emit
pnpm lint          # oxlint
pnpm build         # tsgo -> dist/ (ESM + .d.ts)
pnpm docs:build    # render this README into site/ for GitHub Pages
```

Run the example end-to-end:

```sh
node --experimental-strip-types examples/basic.ts
```

---

## License

[MIT](./LICENSE) © WjcmeAFJb
