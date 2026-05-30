import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Container, ref } from "../src/index.ts";

// --- the example object graph, fleshed out -----------------------------------

class Bar {
  val = 5;
  hello(): void {
    console.log("Hello!" + this.val);
  }
}

interface FooDeps {
  bar: Bar;
  dep2: () => Bar; // lazy ref
  scoped: {
    dep3: Bar; // unique per scope
  };
  scope: {
    userId: string; // scope data
  };
}

class Base {
  constructor() {
    console.log("Hello");
  }
  static hi(): void {
    console.log("123");
  }
}

class Foo extends Base {
  // `readonly` (not `private`) so the tests can assert on the wiring.
  constructor(readonly deps: FooDeps) {
    super();
  }
  hello(): void {
    this.deps.bar.hello();
    console.log("Current user:", this.deps.scope.userId);
    console.log("Scoped val " + this.deps.scoped.dep3.val);
  }
}

const build = () =>
  new Container(Foo, () => ({
    bar: Bar,
    dep2: ref(Bar),
    scoped: { dep3: Bar },
  }));

let log: ReturnType<typeof vi.spyOn>;
beforeEach(() => {
  log = vi.spyOn(console, "log").mockImplementation(() => {});
});
afterEach(() => {
  log.mockRestore();
});

// --- singletons --------------------------------------------------------------

describe("singletons (container lifetime)", () => {
  it("returns the same root instance from the container", () => {
    const container = build();
    const foo = container.get(Foo);
    const foo2 = container.get(Foo);
    expect(foo).toBeInstanceOf(Foo);
    expect(foo).toBe(foo2);
  });

  it("shares a singleton dep across every consumer (container + scopes)", () => {
    const container = build();
    const scope = container.createScope({ userId: "x" });
    expect(container.get(Foo).deps.bar).toBe(scope.get(Foo).deps.bar);
  });

  it("resolves a bare class via get() as the same singleton it injects", () => {
    const container = build();
    expect(container.get(Bar)).toBe(container.get(Foo).deps.bar);
  });
});

// --- refs --------------------------------------------------------------------

describe("ref (lazy, memoized)", () => {
  it("hands back a function that memoizes its instance", () => {
    const foo = build().get(Foo);
    expect(typeof foo.deps.dep2).toBe("function");
    expect(foo.deps.dep2()).toBe(foo.deps.dep2());
  });

  it("resolves to the same container singleton as the eager dep", () => {
    const foo = build().get(Foo);
    expect(foo.deps.dep2()).toBe(foo.deps.bar);
  });
});

// --- scopes ------------------------------------------------------------------

describe("scoped (per-scope lifetime)", () => {
  it("returns the same root within a scope, a different one across scopes", () => {
    const container = build();
    const scope = container.createScope({ userId: "testid" });
    const scopedFoo = scope.get(Foo);
    const scopedFoo2 = scope.get(Foo);
    expect(scopedFoo).toBe(scopedFoo2);
    expect(scopedFoo).not.toBe(container.get(Foo));
  });

  it("gives each scope its own scoped instance, stable within the scope", () => {
    const container = build();
    const a = container.createScope({ userId: "a" });
    const b = container.createScope({ userId: "b" });
    const depA = a.get(Foo).deps.scoped.dep3;
    const depB = b.get(Foo).deps.scoped.dep3;
    expect(depA).toBeInstanceOf(Bar);
    expect(depA).toBe(a.get(Foo).deps.scoped.dep3); // stable within scope a
    expect(depA).not.toBe(depB); // distinct across scopes
  });

  it("keeps scoped instances distinct from the singleton of the same class", () => {
    const foo = build().createScope({ userId: "a" }).get(Foo);
    expect(foo.deps.scoped.dep3).not.toBe(foo.deps.bar);
  });
});

// --- scope data --------------------------------------------------------------

describe("scope data", () => {
  it("injects the values passed to createScope as deps.scope", () => {
    const foo = build().createScope({ userId: "testid" }).get(Foo);
    expect(foo.deps.scope.userId).toBe("testid");
  });

  it("makes hello() read the live scope + wired deps", () => {
    const foo = build().createScope({ userId: "testid" }).get(Foo);
    foo.hello();
    expect(log).toHaveBeenCalledWith("Hello!5");
    expect(log).toHaveBeenCalledWith("Current user:", "testid");
    expect(log).toHaveBeenCalledWith("Scoped val 5");
  });
});

// --- inheritance / construction ---------------------------------------------

describe("class semantics", () => {
  it("runs the base constructor and preserves the prototype chain", () => {
    const foo = build().get(Foo);
    expect(foo).toBeInstanceOf(Base);
    expect(log).toHaveBeenCalledWith("Hello");
  });

  it("keeps static members reachable on the root class", () => {
    expect(typeof Foo.hi).toBe("function");
  });
});
