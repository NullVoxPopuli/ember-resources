// @ts-ignore
import { getValue } from '@glimmer/tracking/primitives/cache';
import { assert } from '@ember/debug';
import { associateDestroyableChild } from '@ember/destroyable';
// @ts-ignore
import { invokeHelper } from '@ember/helper';

import { ReadonlyCell } from './cell.ts';
import { isStandardDecoratorContext } from './standard-decorators.ts';

import type {
  StandardAccessorDecorator,
  StandardAccessorTarget,
  StandardDecoratorContext,
} from './standard-decorators.ts';
import type {
  INTERNAL,
  InternalFunctionResourceConfig,
  Reactive,
  Stage1DecoratorDescriptor,
} from './types.ts';

type Config =
  | { [INTERNAL]: true; type: string; definition: unknown }
  | InternalFunctionResourceConfig;

type NonInstanceType<K> = K extends InstanceType<any> ? object : K;
type DecoratorKey<K> = K extends string | symbol ? K : never;

/**
 * With standard decorators, the property must be an `accessor`
 *
 * ```js
 * import { resource, use } from 'ember-resources';
 *
 * const Clock = resource(() => 2);
 *
 * class MyClass {
 *   @use accessor data = Clock;
 * }
 *
 * (new MyClass()).data === 2
 * ```
 */
export function use<Context extends { kind: string; addInitializer: unknown }>(
  // TypeScript prefers an overload without `any`, and the full types have it
  target: { get: unknown; set: unknown },
  // Without this check, `use(this, x)` picks this overload when the type of `x` is `any`
  context: Context & (0 extends 1 & Context ? never : unknown),
): void;

/**
 * The `@use(...)` decorator can be used to use a Resource in javascript classes
 *
 * ```js
 * import { resource, use } from 'ember-resources';
 *
 * const Clock = resource( ... );
 *
 * class Demo {
 *   @use(Clock) time;
 * }
 * ```
 *
 * With standard decorators, the property must be an `accessor`:
 *
 * ```js
 * class Demo {
 *   @use(Clock) accessor time;
 * }
 * ```
 */
export function use<Value>(
  definition: Value | (() => Value),
): PropertyDecorator & StandardAccessorDecorator;

/**
 * The `@use` decorator can be used to use a Resource in javascript classes
 *
 * ```js
 * import { resource, use } from 'ember-resources';
 *
 * const Clock = resource(() => 2);
 *
 * class MyClass {
 *   @use data = Clock;
 * }
 *
 * (new MyClass()).data === 2
 * ```
 */
export function use<Prototype, Key>(
  prototype: NonInstanceType<Prototype>,
  key: DecoratorKey<Key>,
  descriptor?: Stage1DecoratorDescriptor,
): void;

/**
 * The `use function can be used to use a Resource in javascript classes
 *
 * Note that when using this version of `use`, the value is only accessible on the `current`
 * property.
 *
 * ```js
 * import { resource, use } from 'ember-resources';
 *
 * const Clock = resource( ... );
 *
 * class Demo {
 *   data = use(this, Clock);
 * }
 *
 * (new Demo()).data.current === 2
 * ```
 */
export function use<Value>(
  parent: object,
  definition: Value | (() => Value),
  _?: never,
): Reactive<Value extends Reactive<any> ? Value['current'] : Value>;

export function use(
  ...args:
    | Parameters<typeof initializerDecorator>
    | Parameters<typeof argumentToDecorator>
    | Parameters<typeof classContextLink>
    | Parameters<typeof accessorDecorator>
) {
  if (args.length === 3) {
    return initializerDecorator(...(args as Parameters<typeof initializerDecorator>));
  }

  if (args.length === 2) {
    if (isStandardDecoratorContext(args[1])) {
      return accessorDecorator(args[0] as StandardAccessorTarget, args[1]);
    }

    if (typeof args[1] !== 'string' && typeof args[1] !== 'symbol') {
      return classContextLink(args[0], args[1]);
    }
  }

  if (args.length === 1) {
    return argumentToDecorator(args[0]);
  }

  assert(`Unknown arity for \`use\`. Received ${args.length} arguments`, false);
}

function getCurrentValue<Value>(value: Value | Reactive<Value>): Value {
  /**
   * If we are working with a cell, forward the '.current' call to it.
   */
  if (typeof value === 'object' && value !== null && 'current' in value) {
    return value.current;
  }

  return value;
}

function classContextLink<Value>(
  context: object,
  definition: Value | (() => Value),
): Reactive<Value> {
  let cache: ReturnType<typeof invokeHelper>;

  return new ReadonlyCell<Value>(() => {
    if (!cache) {
      cache = invokeHelper(context, definition as object);

      associateDestroyableChild(context, cache);
    }

    let value = getValue(cache);

    return getCurrentValue(value) as Value;
  });
}

function argumentToDecorator<Value>(
  definition: Value | (() => Value),
): PropertyDecorator & StandardAccessorDecorator {
  return (
    prototype: object,
    key: string | symbol | StandardDecoratorContext,
    descriptor?: Stage1DecoratorDescriptor,
  ): void => {
    if (isStandardDecoratorContext(key)) {
      return accessorDecorator(prototype as StandardAccessorTarget, key, definition);
    }

    // TS's types for decorators use the Stage2 implementation, even though Babel uses Stage 1
    if (!descriptor) return;

    assert(`@use can only be used with string-keys`, typeof key === 'string');

    assert(
      `When @use(...) is passed a resource, an initialized value is not allowed. ` +
        `\`@use(Clock) time;`,
      !descriptor.initializer,
    );

    let newDescriptor = descriptorGetter(definition);

    return newDescriptor as unknown as void /* Thanks, TS and Stage 2 Decorators */;
  };
}

interface UsableConfig {
  type: string;
  definition: unknown;
}

export type UsableFn<Usable extends UsableConfig> = (
  context: object,
  config: Usable,
  // This return type *would be* ReturnType<typeof invokeHelper>
  // But the DT types for @ember/helper don't have *any* of the helper-manager things.
) => unknown;

const USABLES = new Map<string, UsableFn<any>>();

/**
 * Register with the usable system.
 * This is only needed for for the `@use` decorator, as use(this, Helper) is a concise wrapper
 * around the helper-manager system.
 *
 * The return type must be a "Cache" returned from `invokeHelper` so that `@use`'s usage of `getValue` gets the value (as determined by the helper manager you wrote for your usable).
 */
export function registerUsable<Usable extends UsableConfig>(
  /**
   * The key to register the usable under.
   *
   * All usables must have a `type`.
   *
   * Any usable matching the registered type will used the passed function to
   *   create its Cache -- this is typically the return result of `invokeHelper`,
   *
   * Any usables must have a `type` property matching this string
   */
  type: string,
  /**
   * Receives the the parent context and object passed to the `@use` decorator.
   */
  useFn: UsableFn<Usable>,
) {
  assert(`type may not overlap with an existing usable`, !USABLES.has(type));

  USABLES.set(type, useFn);
}

function descriptorGetter(initializer: unknown | (() => unknown)) {
  let caches = new WeakMap<object, any>();

  return {
    get(this: object) {
      let cache = caches.get(this);

      if (!cache) {
        let config = (
          typeof initializer === 'function' ? initializer.call(this) : initializer
        ) as Config;

        let usable = USABLES.get(config.type);

        assert(
          `Expected the initialized value with @use to have been a registerd "usable". Available usables are: ${[
            ...USABLES.keys(),
          ]}`,
          usable,
        );

        cache = usable(this, config);

        assert(`Failed to create cache for usable: ${config.type}`, cache);

        caches.set(this as object, cache);
        associateDestroyableChild(this, cache);
      }

      let value = getValue(cache);

      return getCurrentValue(value);
    },
  };
}

function accessorDecorator(
  target: StandardAccessorTarget,
  context: StandardDecoratorContext,
  definition?: unknown,
): void {
  assert(
    `With standard decorators, @use can only be used on an accessor. For example, ` +
      `\`@use accessor ${String(context.name)} = Clock;\` or ` +
      `\`@use(Clock) accessor ${String(context.name)};\``,
    context.kind === 'accessor',
  );

  let { get } = descriptorGetter(
    definition ??
      function (this: object) {
        let initial = target.get.call(this);

        assert(
          `@use may only be used on initialized properties. For example, ` +
            `\`@use accessor foo = resource(() => { ... })\``,
          initial,
        );

        return initial;
      },
  );

  return {
    get,
    set() {
      throw new Error(`Cannot set ${String(context.name)}, because @use manages its value.`);
    },
  } as unknown as void;
}

function initializerDecorator(
  _prototype: object,
  key: string | symbol,
  descriptor?: Stage1DecoratorDescriptor,
): void {
  // TS's types for decorators use the Stage2 implementation, even though Babel uses Stage 1
  if (!descriptor) return;

  assert(`@use can only be used with string-keys`, typeof key === 'string');

  let { initializer } = descriptor;

  assert(
    `@use may only be used on initialized properties. For example, ` +
      `\`@use foo = resource(() => { ... })\` or ` +
      `\`@use foo = SomeResource.from(() => { ... });\``,
    initializer,
  );

  return descriptorGetter(initializer) as unknown as void /* Thanks, TS and Stage 2 Decorators */;
}
