/**
 * Vite turns a stylesheet import into a side effect and gives it no runtime
 * value, so there is nothing to describe beyond "this resolves".
 */
declare module "*.css";

/** `?inline` asks Vite for the stylesheet as a string instead. The embed uses
 * it to put its CSS into pages and frames it does not own. */
declare module "*.css?inline" {
  const css: string;
  export default css;
}
