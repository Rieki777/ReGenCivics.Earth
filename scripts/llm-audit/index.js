// `node --test scripts/llm-audit/` hands this folder to Node as if it were one
// file, and Node then runs the folder's index.js. So this file is the door to
// the tests: it loads them and does nothing else. The audit itself is audit.mjs.
//
// lib.test.mjs tests each rule alone. audit.test.mjs runs the whole audit
// against a made-up site, with no request leaving the machine.
import "./lib.test.mjs";
import "./audit.test.mjs";
