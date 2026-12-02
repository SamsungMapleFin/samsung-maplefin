// Local ESLint rules for the Maple 5.1 repaint quirks (docs/PERFORMANCE.md "Primitives" + "Quirks").
// Outside the primitives module (src/ui/dom.ts) DOM work that Maple repaints badly is an error; an
// intended exception carries `// eslint-disable-next-line maple/<rule> -- <reason>`.
//   maple/img-size        every <img ...> in HTML string building has width= and height= (an <img>
//                         without them that gets its src later repaints from the screen origin)
//   maple/no-nested-markup  innerHTML / setHtml / setPage / setFlat with a <div> inside another <div> in
//                         the same string (a newly inserted nested box is invalidated at its parent-relative
//                         coordinates as if they were screen coordinates: repaint from near the origin)

/** the parts of a string concatenation ('a' + x + 'b'): literal text, expressions as \u0000 */
function joined(node) {
  if (node.type === 'Literal' && typeof node.value === 'string') return node.value;
  if (node.type === 'TemplateLiteral') return node.quasis.map((q) => q.value.cooked).join('\u0000');
  if (node.type === 'BinaryExpression' && node.operator === '+') return joined(node.left) + joined(node.right);
  return '\u0000';
}

/** the outermost node of a + chain (checked once, not per sub-expression) */
function isChainRoot(node) {
  const p = node.parent;
  return !(p && p.type === 'BinaryExpression' && p.operator === '+');
}

const imgSize = {
  meta: { type: 'problem', docs: { description: '<img> markup must carry width= and height=' }, schema: [] },
  create(ctx) {
    function check(node) {
      if (!isChainRoot(node)) return;
      const s = joined(node);
      if (s.indexOf('<img') < 0) return;
      const re = /<img\b([^>]*)/g;
      let m;
      while ((m = re.exec(s))) {
        const attrs = m[1];
        if (!/\bwidth=/.test(attrs) || !/\bheight=/.test(attrs)) {
          ctx.report({ node, message: '<img> without width= and height=: Maple repaints it from the screen origin when its src changes (use asset() / photo() from dom.ts).' });
          return;
        }
      }
    }
    return { Literal: check, TemplateLiteral: check, BinaryExpression: check };
  },
};

const SINKS = { setHtml: 1, setPage: 1, setFlat: 1 };

function nestedDiv(s) {
  // depth of <div ...> ... </div> in the literal text; expressions are opaque
  let depth = 0;
  const re = /<div\b|<\/div>/g;
  let m;
  while ((m = re.exec(s))) {
    if (m[0] === '</div>') depth = Math.max(0, depth - 1);
    else {
      if (depth > 0) return true;
      depth++;
    }
  }
  return false;
}

const noNested = {
  meta: { type: 'problem', docs: { description: 'no nested <div> markup in a dynamic innerHTML' }, schema: [] },
  create(ctx) {
    function check(node, value) {
      if (value && nestedDiv(joined(value))) {
        ctx.report({ node, message: 'Nested <div> in rebuilt markup: Maple invalidates new nested boxes from near the screen origin. Use flat markup (dom.ts flatRegion / setFlat) or change existing elements.' });
      }
    }
    return {
      AssignmentExpression(node) {
        if (node.left.type === 'MemberExpression' && node.left.property && node.left.property.name === 'innerHTML') check(node, node.right);
      },
      CallExpression(node) {
        const c = node.callee;
        const name = c.type === 'Identifier' ? c.name : c.type === 'MemberExpression' && c.property ? c.property.name : '';
        if (SINKS[name] && node.arguments[1]) check(node, node.arguments[1]);
      },
    };
  },
};

export default { rules: { 'img-size': imgSize, 'no-nested-markup': noNested } };
