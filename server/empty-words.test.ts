/**
 * "No messages yet" belongs to an answer that came back empty. A scan on
 * 2026-12-23 found 64 screens that said such a thing for a load that failed as
 * well, so people with conversations, applications and letters read that they
 * had none.
 *
 * The rule: follow the condition in front of the empty words back to the query
 * it asks about. The page has to know whether that query failed, with
 * `honest(...)` (components/DidNotLoad.tsx) or by itself. The first version
 * looked for any `.error` anywhere in the file, so one honest list excused a
 * silent one beside it, and it blamed pages that ask `isSuccess`.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "client", "src");
const EMPTY = /^\s*(No |Nothing |Be the first|You haven|You have no|You're clear|There are no|There's nothing|All caught up|None yet)/;
/** What a page can ask a query to learn that it failed. */
const KNOWS = "failed|unanswered|isError|isSuccess|error|status|errorUpdateCount";

/** Read one by one: their empty words are true whatever the server does. */
const TRUE_ANYWAY: Record<string, string> = {
  "components/GlobeMap.tsx": "the map brings most of its places along, and these words are about the filters",
  "pages/Glossary.tsx": "the page brings its terms along, and these words are about the search",
};

const all = (root: ts.Node, test: (n: ts.Node) => boolean): ts.Node[] => {
  const found: ts.Node[] = [];
  const look = (n: ts.Node) => { if (test(n)) found.push(n); ts.forEachChild(n, look); };
  look(root);
  return found;
};
/** The outermost function around a node: the component it is drawn by. */
const componentOf = (node: ts.Node): ts.Node | null => {
  let outer: ts.Node | null = null;
  for (let p = node.parent; p; p = p.parent) if (ts.isFunctionLike(p)) outer = p;
  return outer;
};
/** The names a piece of code reads. */
const names = (node: ts.Node) => new Set(
  all(node, (n) => ts.isIdentifier(n)
    && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n)
    && !(ts.isPropertyAssignment(n.parent) && n.parent.name === n)).map((n) => (n as ts.Identifier).text),
);
const asksTheServer = (n: ts.Node) => ts.isCallExpression(n) && ts.isPropertyAccessExpression(n.expression) && /^use(Infinite)?Query$/.test(n.expression.name.text);
const property = (e: ts.BindingElement) => (e.propertyName ?? e.name).getText();

/** The empty words in a file that no failure can stop, each with the query it takes for empty. */
export function silentWords(file: string, text: string): string[] {
  if (!/\.use(Infinite)?Query\(/.test(text)) return [];
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const queries = all(source, (n) => ts.isVariableDeclaration(n) && !!n.initializer && !ts.isFunctionLike(n.initializer)
    && all(n.initializer, asksTheServer).length === 1 && !all(n.initializer, ts.isFunctionLike).some((f) => all(f, asksTheServer).length)) as ts.VariableDeclaration[];
  const silent: string[] = [];
  for (const component of new Set(queries.map(componentOf))) {
    if (!component) continue;
    const body = component.getText();
    const variables = all(component, (n) => ts.isVariableDeclaration(n) && !!n.initializer) as ts.VariableDeclaration[];
    const known = queries.filter((q) => componentOf(q) === component).map((q) => {
      const bound = ts.isObjectBindingPattern(q.name) ? [...q.name.elements] : null;
      const dataPart = bound?.find((e) => property(e) === "data");
      const own = q.name.getText();
      const knows = bound
        ? bound.some((e) => new RegExp(`^(${KNOWS})$`).test(property(e)))
        : new RegExp(`\\b${own}\\.(${KNOWS})\\b|\\{[^{}]*\\b(${KNOWS})\\b[^{}]*\\} = ${own}\\b|(query|question)=\\{${own}\\}|didNotLoad\\(${own}\\)`).test(body);
      // Everything worked out from its answer counts as its answer.
      const from = new Set(bound ? (dataPart ? names(dataPart.name) : []) : [own]);
      for (let grew = true; grew;) {
        grew = false;
        for (const v of variables) {
          if (v === q || all(v.initializer!, asksTheServer).length || /^use(Mutation|State|Ref)\b/.test(v.initializer!.getText())) continue;
          const made = [...names(v.name)];
          if (made.every((n) => from.has(n)) || ![...names(v.initializer!)].some((n) => from.has(n))) continue;
          made.forEach((n) => from.add(n));
          grew = true;
        }
      }
      const raw = bound ? (dataPart && !dataPart.initializer ? dataPart.name.getText() : null) : `${own}.data`;
      const answer = raw ? [raw, ...variables.filter((v) => v.initializer!.getText() === raw).map((v) => v.name.getText())] : [];
      return { own, knows, from, answer };
    });
    const words = all(component, (n) => (ts.isJsxText(n) && EMPTY.test(n.text)) || (ts.isStringLiteral(n) && EMPTY.test(n.text) && ts.isConditionalExpression(n.parent)));
    for (const word of words) {
      /** Each condition on the way to the words, and whether they stand on its yes side. */
      const conditions: Array<{ is: ts.Node; yes: boolean }> = [];
      for (let child: ts.Node = word, p = word.parent; p && p !== component; child = p, p = p.parent) {
        if (ts.isConditionalExpression(p) && child !== p.condition) conditions.push({ is: p.condition, yes: child === p.whenTrue });
        else if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && child === p.right) conditions.push({ is: p.left, yes: true });
        else if (ts.isIfStatement(p) && child !== p.expression) conditions.push({ is: p.expression, yes: child === p.thenStatement });
      }
      if (!conditions.length) continue;
      const asked = names(conditions[0]!.is);
      /** Said only with an answer in hand: behind `notes.data &&`, `data.rows`, or a return for when there is none. */
      const inHand = (q: (typeof known)[number]) => {
        for (const called of q.answer) {
          const raw = called.replace(/[.$]/g, "\\$&");
          const guarded = new RegExp(`(^|[^!\\w.])${raw}(\\s*&&|\\s*$)`);
          const opened = new RegExp(`(^|[^!\\w.])${raw}\\.\\w`);
          // On the no side of `rows && rows.length`, there may be no rows at all.
          if (conditions.some((c) => (c.yes ? guarded.test(c.is.getText()) || opened.test(c.is.getText()) : opened.test(c.is.getText()) && !guarded.test(c.is.getText())))) return true;
        }
        return all(component, (n) => ts.isIfStatement(n) && n.getEnd() < word.getStart() && componentOf(n) === component && /\breturn\b/.test(n.thenStatement.getText())
          && [...q.from].some((name) => new RegExp(`!${name}(\\.data)?(\\)|\\s|$)`).test((n as ts.IfStatement).expression.getText()))).length > 0;
      };
      const about = known.filter((q) => [...asked].some((n) => q.from.has(n)) && !inHand(q));
      if (about.length && about.every((q) => !q.knows)) {
        silent.push(`${file}:${source.getLineAndCharacterOfPosition(word.getStart()).line + 1} "${(word as ts.JsxText).text.trim().slice(0, 40)}" (${about.map((q) => q.own.replace(/\s+/g, " ").slice(0, 40)).join(", ")})`);
      }
    }
  }
  return silent;
}

describe("empty words", () => {
  it("are never all a screen has to say", () => {
    const found = readdirSync(SRC, { recursive: true })
      .map((f) => String(f).split("\\").join("/"))
      .filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx") && !(f in TRUE_ANYWAY))
      .flatMap((f) => silentWords(f, readFileSync(join(SRC, f), "utf8")));
    expect(found).toEqual([]);
  }, 60_000);

  const page = (query: string, body: string) => silentWords("Page.tsx", `export function Page() {\n${query}\nreturn <main>${body}</main>;\n}`);
  it("are caught beside a list that is honest", () => {
    const two = `const a = honest(trpc.a.list.useQuery()); const { data: rows = [], isLoading } = trpc.b.list.useQuery(); const shown = rows.filter(Boolean);`;
    expect(page(`const { data: rows } = trpc.b.list.useQuery();`, `{rows && rows.length > 0 ? <ul /> : <p>No letters yet.</p>}`)).toHaveLength(1);
    expect(page(two, `{a.failed ? <DidNotLoad query={a}>x</DidNotLoad> : null}{!isLoading && shown.length === 0 && <p>No letters yet.</p>}`)).toHaveLength(1);
  });
  it("are fine where the page knows, however it asks", () => {
    expect(page(`const { data, isSuccess } = trpc.b.list.useQuery();`, `{isSuccess && !data?.length && <p>No letters yet.</p>}`)).toEqual([]);
    expect(page(`const b = trpc.b.list.useQuery();`, `{b.data && b.data.length === 0 && <p>No letters yet.</p>}`)).toEqual([]);
    expect(page(`const b = honest(trpc.b.list.useQuery()); const { data, failed } = b;`, `{failed ? <DidNotLoad query={b}>x</DidNotLoad> : !data?.length ? <p>No letters yet.</p> : null}`)).toEqual([]);
    expect(page(`const { data } = trpc.b.list.useQuery(); if (!data) return null;`, `{data.length === 0 ? <p>No letters yet.</p> : null}`)).toEqual([]);
  });
});
