import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { resolve } from 'node:path';
import vm from 'node:vm';

const ts: typeof import('typescript') = createRequire(new URL('../../mobile/package.json', import.meta.url))('typescript');

// VM exports and lightweight native/React stubs are deliberately partial and heterogeneous.
// Keep their dynamic types at this test boundary; pure modules can request their real export type.
export type TestValue = any;
export type TestModule = Record<string, TestValue>;
export type TestNode = { type: TestValue; props: TestModule };
type Stub = string | number | boolean | null | undefined | Stub[] | Stubs | ((...args: TestValue[]) => TestValue);
export type Stubs = { [name: string]: Stub };

/** Load app code with explicit test doubles; unexpected imports never reach native APIs or the network. */
export function load<T = TestModule>(file: string, modules: Stubs = {}, globals: TestModule = {}): T {
  const source = readFileSync(resolve(import.meta.dirname, '../../mobile/src', file), 'utf8');
  const code = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS,
    target: ts.ScriptTarget.ES2022, jsx: ts.JsxEmit.ReactJSX, esModuleInterop: true } }).outputText;
  const exports = {};
  vm.runInNewContext(code, { exports, require: (name: string) => {
    // Design tokens are plain constants with no imports, so screens get the real ones unless a test stubs them.
    if (name === '@/design/tokens' && !(name in modules)) return load('design/tokens.ts');
    if (!(name in modules)) throw new Error(`unexpected import: ${name}`);
    return modules[name];
  }, URL, URLSearchParams, Headers, TextDecoder, AbortController, setTimeout, clearTimeout, console, ...globals, process: { env: {
    EXPO_PUBLIC_API_BASE_URL: 'https://api.test', EXPO_PUBLIC_SUPABASE_URL: 'https://db.test',
    EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
  } } });
  return exports as T;
}

/** Compare serialized values across the isolated VM realm. */
export const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
export const jsx = (type: TestValue, props: TestModule): TestNode => ({ type, props });
export const deferred = <T = void>() => Promise.withResolvers<T>();

/** Walk rendered children without invoking component functions. */
export function nodes(node: TestValue): TestNode[] {
  if (!node || typeof node !== 'object') return [];
  if (Array.isArray(node)) return node.flatMap(nodes);
  return [node, ...nodes(node.props.children)];
}
