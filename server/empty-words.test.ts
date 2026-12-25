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
 *
 * `isError` by itself doesn't count as knowing: without a signal a question
 * waits, which is neither an answer nor an error. And it must not take a page
 * away: a re-read that fails behind an open page is an error with the data
 * still in hand, and four pages dropped a half-written answer for it
 * (2026-12-24). The second check is about that.
 */
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import ts from "typescript";
import { describe, expect, it } from "vitest";

const SRC = join(__dirname, "..", "client", "src");
const EMPTY = /^\s*(No |Nothing |Be the first|You haven|You have no|You're clear|There are no|There's nothing|All caught up|None yet|We couldn't find)/;
/** What a page can ask a query to learn that it has no answer. */
const KNOWS = "failed|unanswered|isSuccess";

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

/** Words kept in a constant (shared/crowdpoolCopy.ts and others), by "NAME.key" and "NAME". */
export function wordsIn(text: string): Record<string, string> {
  const words: Record<string, string> = {};
  if (!/const [A-Z][A-Z0-9_]+ =/.test(text)) return words;
  const source = ts.createSourceFile("words.ts", text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  for (const statement of source.statements) {
    if (!ts.isVariableStatement(statement)) continue;
    for (const { name, initializer } of statement.declarationList.declarations) {
      const value = initializer && ts.isAsExpression(initializer) ? initializer.expression : initializer;
      if (!value) continue;
      if (ts.isStringLiteral(value)) words[name.getText()] = value.text;
      if (ts.isObjectLiteralExpression(value)) for (const p of value.properties) if (ts.isPropertyAssignment(p) && ts.isStringLiteral(p.initializer)) words[`${name.getText()}.${p.name.getText()}`] = p.initializer.text;
    }
  }
  return words;
}

/** The empty words in a file that no failure can stop, each with the query it takes for empty. */
export function silentWords(file: string, text: string, constants: Record<string, string> = {}): string[] {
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
    const words = all(component, (n) => (ts.isJsxText(n) && EMPTY.test(n.text))
      || (ts.isStringLiteral(n) && EMPTY.test(n.text) && ts.isConditionalExpression(n.parent))
      || ((ts.isPropertyAccessExpression(n) || ts.isIdentifier(n)) && ts.isJsxExpression(n.parent) && EMPTY.test(constants[n.getText()] ?? "")));
    for (const word of words) {
      /** Each condition on the way to the words, and whether they stand on its yes side. */
      const conditions: Array<{ is: ts.Node; yes: boolean }> = [];
      for (let child: ts.Node = word, p = word.parent; p && p !== component; child = p, p = p.parent) {
        if (ts.isConditionalExpression(p) && child !== p.condition) conditions.push({ is: p.condition, yes: child === p.whenTrue });
        else if (ts.isBinaryExpression(p) && p.operatorToken.kind === ts.SyntaxKind.AmpersandAmpersandToken && child === p.right) conditions.push({ is: p.left, yes: true });
        else if (ts.isIfStatement(p) && child !== p.expression) conditions.push({ is: p.expression, yes: child === p.thenStatement });
      }
      // Words at the end of a page stand on the no side of every return before them.
      if (!conditions.length) {
        for (const n of all(component, ts.isIfStatement) as ts.IfStatement[]) {
          if (n.getEnd() < word.getStart() && componentOf(n) === component && /^\{?\s*return\b/.test(n.thenStatement.getText())) conditions.push({ is: n.expression, yes: false });
        }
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
        silent.push(`${file}:${source.getLineAndCharacterOfPosition(word.getStart()).line + 1} "${((word as ts.JsxText).text ?? word.getText()).trim().slice(0, 40)}" (${about.map((q) => q.own.replace(/\s+/g, " ").slice(0, 40)).join(", ")})`);
      }
    }
  }
  return silent;
}

/** Where a failure puts something else in the place of a page without asking whether there is anything to show. */
export function throwsAway(file: string, text: string): string[] {
  if (!/\.use(Infinite)?Query\(/.test(text) || !/\b(isError|error)\b/.test(text)) return [];
  const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const queries = all(source, (n) => ts.isVariableDeclaration(n) && !!n.initializer && !ts.isFunctionLike(n.initializer) && all(n.initializer, asksTheServer).length === 1) as ts.VariableDeclaration[];
  const found: string[] = [];
  for (const q of queries) {
    const component = componentOf(q);
    if (!component) continue;
    const bound = ts.isObjectBindingPattern(q.name) ? [...q.name.elements] : null;
    const signs = bound ? bound.filter((e) => /^(isError|error)$/.test(property(e))).map((e) => e.name.getText()) : [`${q.name.getText()}.isError`, `${q.name.getText()}.error`];
    const answer = bound ? bound.filter((e) => property(e) === "data").flatMap((e) => [...names(e.name)]) : [`${q.name.getText()}.data`];
    const about = (n: ts.Node, what: string[]) => all(n, (x) => (ts.isIdentifier(x) || ts.isPropertyAccessExpression(x)) && what.includes(x.getText()) && !(ts.isPropertyAccessExpression(x.parent) && x.parent.name === x)).length > 0;
    for (const n of all(component, (x) => ts.isConditionalExpression(x) || ts.isIfStatement(x))) {
      const [asks, instead, otherwise] = ts.isConditionalExpression(n) ? [n.condition, n.whenTrue, n.whenFalse] : [(n as ts.IfStatement).expression, (n as ts.IfStatement).thenStatement, null];
      const draws = all(instead, (x) => ts.isJsxElement(x) || ts.isJsxSelfClosingElement(x)).length > 0;
      if (!draws || !about(asks, signs) || about(asks, answer)) continue;
      // Beside the page, or in the place of nothing, it takes nothing away.
      if (otherwise ? !all(otherwise, (x) => ts.isJsxElement(x) || ts.isJsxSelfClosingElement(x)).length : !/\breturn\b/.test(instead.getText())) continue;
      found.push(`${file}:${source.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${asks.getText().replace(/\s+/g, " ").slice(0, 60)}`);
    }
  }
  return found;
}

const pages = () => readdirSync(SRC, { recursive: true })
  .map((f) => String(f).split("\\").join("/"))
  .filter((f) => f.endsWith(".tsx") && !f.endsWith(".test.tsx"))
  .map((f) => ({ f, text: readFileSync(join(SRC, f), "utf8") }));

describe("a page somebody is reading", () => {
  it("is never taken away by a re-read that failed", () => {
    expect(pages().flatMap(({ f, text }) => throwsAway(f, text))).toEqual([]);
  }, 60_000);

  const page = (query: string, body: string) => throwsAway("Page.tsx", `export function Page() {\n${query}\n${body}\n}`);
  it("is found when a page asks only for the error", () => {
    expect(page("const { data, error } = trpc.b.list.useQuery();", "if (error) return <p>It broke</p>; return <Form rows={data} />;")).toHaveLength(1);
    expect(page("const b = trpc.b.list.useQuery();", "return <main>{b.isLoading ? <Spinner /> : b.isError ? <p>It broke</p> : <Form rows={b.data} />}</main>;")).toHaveLength(1);
  });
  it("is fine when it asks for the data too, or only adds a line", () => {
    expect(page("const { data, error } = trpc.b.list.useQuery();", "if (error && !data) return <p>It broke</p>; return <Form rows={data} />;")).toEqual([]);
    expect(page("const b = trpc.b.list.useQuery();", "return <main>{b.isError ? <p>It broke</p> : null}<Form rows={b.data} /></main>;")).toEqual([]);
  });
});

describe("empty words", () => {
  it("are never all a screen has to say", () => {
    const shared = join(__dirname, "..", "shared");
    const copy = readdirSync(shared, { recursive: true }).map(String).filter((f) => f.endsWith(".ts") && !f.endsWith(".test.ts")).map((f) => readFileSync(join(shared, f), "utf8"));
    const all = pages();
    const constants = Object.assign({}, ...[...copy, ...all.map((p) => p.text)].map(wordsIn));
    expect(all.filter(({ f }) => !(f in TRUE_ANYWAY)).flatMap(({ f, text }) => silentWords(f, text, constants))).toEqual([]);
  }, 60_000);

  const page = (query: string, body: string) => silentWords("Page.tsx", `export function Page() {\n${query}\nreturn <main>${body}</main>;\n}`);
  it("are caught beside a list that is honest", () => {
    const two = `const a = honest(trpc.a.list.useQuery()); const { data: rows = [], isLoading } = trpc.b.list.useQuery(); const shown = rows.filter(Boolean);`;
    expect(page(`const { data: rows } = trpc.b.list.useQuery();`, `{rows && rows.length > 0 ? <ul /> : <p>No letters yet.</p>}`)).toHaveLength(1);
    expect(page(two, `{a.failed ? <DidNotLoad query={a}>x</DidNotLoad> : null}{!isLoading && shown.length === 0 && <p>No letters yet.</p>}`)).toHaveLength(1);
  });
  it("are caught behind a constant, at the end of a page, and beside an error alone", () => {
    const copy = wordsIn(`export const GALLERY = { none: "No campaigns yet." } as const;`);
    expect(silentWords("Page.tsx", "export function Page() { const { data, isLoading } = trpc.b.list.useQuery(); return <main>{!isLoading && !data?.length && <p>{GALLERY.none}</p>}</main>; }", copy)).toHaveLength(1);
    expect(silentWords("Page.tsx", "export function Page() { const { data, isLoading } = trpc.b.one.useQuery(); if (isLoading || data) return <Spinner />; return <h1>We couldn't find that campaign.</h1>; }")).toHaveLength(1);
    expect(page("const { data, isError } = trpc.b.list.useQuery();", "{isError ? <p>It broke</p> : !data?.length ? <p>No letters yet.</p> : null}")).toHaveLength(1);
  });
  it("are fine where the page knows, however it asks", () => {
    expect(page(`const { data, isSuccess } = trpc.b.list.useQuery();`, `{isSuccess && !data?.length && <p>No letters yet.</p>}`)).toEqual([]);
    expect(page(`const b = trpc.b.list.useQuery();`, `{b.data && b.data.length === 0 && <p>No letters yet.</p>}`)).toEqual([]);
    expect(page(`const b = honest(trpc.b.list.useQuery()); const { data, failed } = b;`, `{failed ? <DidNotLoad query={b}>x</DidNotLoad> : !data?.length ? <p>No letters yet.</p> : null}`)).toEqual([]);
    expect(page(`const { data } = trpc.b.list.useQuery(); if (!data) return null;`, `{data.length === 0 ? <p>No letters yet.</p> : null}`)).toEqual([]);
  });
});
