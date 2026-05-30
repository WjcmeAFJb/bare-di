/**
 * The motivating example, fleshed out into a runnable script:
 *
 *   node --experimental-strip-types examples/basic.ts
 *
 * (In your own project you would `import { Container, ref } from "bare-di"`.)
 *
 * Note: this file assigns `this.deps` explicitly rather than using a TypeScript
 * parameter property (`constructor(private deps)`) so it runs under Node's
 * type-stripping, which only erases types and can't transform that syntax.
 */
import assert from "node:assert/strict";
import { Container, ref } from "../src/index.ts";

class Bar {
  val = 5;
  hello(): void {
    console.log("Hello!" + this.val);
  }
}

interface FooDeps {
  bar: Bar;
  dep2: () => Bar; // lazy ref
  scoped: { dep3: Bar }; // unique per scope
  scope: { userId: string }; // scope data
}

class Base {
  constructor() {
    console.log("Base constructed");
  }
  static hi(): void {
    console.log("123");
  }
}

class Foo extends Base {
  private deps: FooDeps;
  constructor(deps: FooDeps) {
    super();
    this.deps = deps;
  }
  hello(): void {
    this.deps.bar.hello();
    console.log("Current user:", this.deps.scope.userId);
    console.log("Scoped dep val:", this.deps.scoped.dep3.val);
  }
}

const container = new Container(Foo, () => ({
  bar: Bar,
  dep2: ref(Bar),
  scoped: { dep3: Bar },
}));

const foo = container.get(Foo);
const foo2 = container.get(Foo);
assert(foo === foo2, "root is a singleton per container");

const scope = container.createScope({ userId: "testid" });
const scopedFoo = scope.get(Foo);
const scopedFoo2 = scope.get(Foo);
assert(scopedFoo === scopedFoo2, "root is a singleton per scope");
assert(scopedFoo !== foo, "each scope gets its own root");

scopedFoo.hello();
console.log("All assertions passed ✅");
