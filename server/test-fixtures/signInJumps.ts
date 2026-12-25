/**
 * Where the client sends the browser to a sign-in start, and whether a person
 * asked for it. For tests.
 *
 * client/public/robots.txt closes /api/oauth/, the hand-off to Google or Apple
 * at sign-in. That holds as long as no page a crawler may read goes there by
 * itself. A link or a button that goes there is fine, because a crawler
 * presses nothing. A page that goes there as it loads has nothing else to
 * show, and a crawler that opens it is sent to an address the same file
 * closes.
 *
 * So this reads one source file with the TypeScript parser and finds each
 * place that sets the browser's address to a sign-in start:
 *
 *     window.location.href = getLoginUrl()
 *     window.location.assign(getGoogleLoginUrl(returnTo))
 *
 * A name that holds a sign-in start counts as one:
 *
 *     const { redirectPath = getLoginUrl() } = options;
 *     window.location.href = redirectPath;
 *
 * Then it asks of each jump: does this code run without a person doing
 * something? It does when the jump sits
 *   - outside every function, where it runs as the file loads;
 *   - inside an effect, at any depth, which runs when the page loads;
 *   - straight in the body of a component or a hook, which runs each time the
 *     page draws;
 *   - in callbacks with no name outside any component, such as one handed to
 *     a cache's subscribe;
 *   - in a function with a name that any of the places above calls. Names are
 *     followed as far as they lead inside the file.
 * Any other jump waits for a person: a click handler, a form's submit, a
 * helper that only a handler calls.
 *
 * A callback with no name is judged by the nearest function around it that
 * has one. Inside a component that makes it a handler.
 *
 * It reads one file at a time. A function that another file calls is judged
 * by what this file shows.
 */
import ts from "typescript";

export type SignInJump = {
  /** The line in the file, counted from 1. */
  line: number;
  /** True when the jump waits for a person. False when the page makes it by itself. */
  asked: boolean;
};

/** A call to one of the builders in client/src/const.ts, or the address written out. */
const SIGN_IN_START = /\bget(?:Google|Apple)?LoginUrl\s*\(|["'`]\/api\/oauth\//;
/** The same, as the whole of what a name is given. */
const STARTS_AS_SIGN_IN = /^(?:get(?:Google|Apple)?LoginUrl\s*\(|["'`]\/api\/oauth\/)/;
/** What is assigned to: location or location.href, on window or bare. */
const THE_ADDRESS = /^(?:(?:window|document|globalThis|self)\.)?location(?:\.href)?$/;
/** The calls that go somewhere: location.assign, location.replace, window.open. */
const GOES_THERE = /^(?:(?:window|document|globalThis|self)\.)?location\.(?:assign|replace)$|^(?:window\.)?open$/;
/** A component (Page) or a hook (useGate), by the way React names them. */
const DRAWS_THE_PAGE = /^(?:[A-Z]|use[A-Z])/;

/** A file that names neither a builder nor the address holds no jump, and need not be parsed. */
export function mayHoldSignInJump(text: string): boolean {
  return /LoginUrl|\/api\/oauth\//.test(text);
}

type AnyFunction = ts.ArrowFunction | ts.FunctionExpression | ts.FunctionDeclaration | ts.MethodDeclaration;

function isFunction(node: ts.Node): node is AnyFunction {
  return (
    ts.isArrowFunction(node) ||
    ts.isFunctionExpression(node) ||
    ts.isFunctionDeclaration(node) ||
    ts.isMethodDeclaration(node)
  );
}

/** The functions a node sits in, innermost first. */
function functionsAround(node: ts.Node): AnyFunction[] {
  const found: AnyFunction[] = [];
  for (let up: ts.Node | undefined = node.parent; up !== undefined; up = up.parent) {
    if (isFunction(up)) found.push(up);
  }
  return found;
}

/** Is this node the first argument of the call it sits in? */
function isFirstArgument(node: ts.Node): boolean {
  const call: ts.Node = node.parent;
  if (!ts.isCallExpression(call) || call.arguments.length === 0) return false;
  const first: ts.Node = call.arguments[0];
  return first === node;
}

/** Is this the function handed to useEffect, useLayoutEffect or useInsertionEffect? */
function isEffect(fn: AnyFunction): boolean {
  const call: ts.Node = fn.parent;
  return (
    ts.isCallExpression(call) &&
    isFirstArgument(fn) &&
    /^(?:React\.)?use(?:Layout|Insertion)?Effect$/.test(call.expression.getText())
  );
}

/**
 * The name a function goes by: its own, or the name it is kept under, straight
 * or through a wrapper such as useCallback or memo. Null when it has none.
 */
function nameOf(fn: AnyFunction): string | null {
  if ((ts.isFunctionDeclaration(fn) || ts.isFunctionExpression(fn)) && fn.name !== undefined) return fn.name.text;
  let holder: ts.Node = fn.parent;
  if (ts.isCallExpression(holder) && isFirstArgument(fn)) holder = holder.parent;
  return ts.isVariableDeclaration(holder) && ts.isIdentifier(holder.name) ? holder.name.text : null;
}

/** Every jump to a sign-in start in one source file, in file order. */
export function signInJumps(fileName: string, text: string): SignInJump[] {
  const source = ts.createSourceFile(
    fileName,
    text,
    ts.ScriptTarget.Latest,
    true,
    fileName.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS,
  );

  const nodes: ts.Node[] = [];
  const collect = (node: ts.Node): void => {
    nodes.push(node);
    ts.forEachChild(node, collect);
  };
  collect(source);

  // Names given a sign-in start where they are declared.
  const holders = new Set<string>();
  for (const node of nodes) {
    if (
      (ts.isVariableDeclaration(node) || ts.isBindingElement(node) || ts.isParameter(node)) &&
      ts.isIdentifier(node.name) &&
      node.initializer !== undefined &&
      STARTS_AS_SIGN_IN.test(node.initializer.getText(source).trim())
    ) {
      holders.add(node.name.text);
    }
  }

  const isSignInStart = (written: ts.Expression): boolean =>
    SIGN_IN_START.test(written.getText(source)) || (ts.isIdentifier(written) && holders.has(written.text));

  const goesToSignIn = (node: ts.Node): boolean => {
    if (ts.isBinaryExpression(node) && node.operatorToken.kind === ts.SyntaxKind.EqualsToken) {
      return THE_ADDRESS.test(node.left.getText(source).replace(/\s+/g, "")) && isSignInStart(node.right);
    }
    if (ts.isCallExpression(node)) {
      return (
        GOES_THERE.test(node.expression.getText(source).replace(/\s+/g, "")) &&
        node.arguments.some((argument) => isSignInStart(argument))
      );
    }
    return false;
  };

  /** Every call of a function by its bare name. */
  const callsOf = (name: string): ts.Node[] =>
    nodes.filter(
      (node) => ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === name,
    );

  /**
   * Does the code at this node run without a person doing something? `followed`
   * holds the names already looked into, so a function that calls itself ends.
   */
  const runsUnasked = (node: ts.Node, followed: Set<string>): boolean => {
    const around = functionsAround(node);
    if (around.length === 0 || around.some(isEffect)) return true;
    for (const fn of around) {
      const name = nameOf(fn);
      // A nameless callback runs when the code around it lets it. Look further out.
      if (name === null) continue;
      // Straight in a component's or a hook's body it runs as the page draws.
      // In a callback inside one, it is a handler.
      if (DRAWS_THE_PAGE.test(name)) return fn === around[0];
      // Any other function with a name runs when something calls it.
      if (followed.has(name)) return false;
      followed.add(name);
      return callsOf(name).some((call) => runsUnasked(call, followed));
    }
    // Nameless callbacks all the way out: code outside any component.
    return true;
  };

  const jumps: SignInJump[] = [];
  for (const node of nodes) {
    if (!goesToSignIn(node)) continue;
    jumps.push({
      line: source.getLineAndCharacterOfPosition(node.getStart(source)).line + 1,
      asked: !runsUnasked(node, new Set<string>()),
    });
  }
  return jumps;
}
