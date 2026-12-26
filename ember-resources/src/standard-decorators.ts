/**
 * The parts of the standard decorator context that this library reads.
 *
 * TypeScript has types for this since 5.0,
 * but the published types also have to work without them.
 */
export interface StandardDecoratorContext {
  kind: string;
  name: string | symbol;
  addInitializer: (initializer: (this: any) => void) => void;
}

/**
 * What a standard decorator receives for `accessor` fields.
 */
export interface StandardAccessorTarget {
  get: (this: any) => any;
  set: (this: any, value: any) => void;
}

export type StandardAccessorDecorator = (
  target: StandardAccessorTarget,
  context: StandardDecoratorContext,
) => any;

/**
 * Standard decorators receive two arguments, and the second one is the context.
 */
export function isStandardDecoratorContext(value: unknown): value is StandardDecoratorContext {
  return (
    typeof value === 'object' && value !== null && 'kind' in value && 'addInitializer' in value
  );
}
