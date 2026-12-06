// dc-lite: runtime tối giản để mở các màn mẫu ngoài canvas thiết kế.
// Hỗ trợ đúng phần cú pháp các màn mẫu dùng: {{ đường.dẫn }}, <sc-for>, <sc-if>, onClick/onChange,
// class Component extends DCLogic { renderVals() } và this.setState(). Chỉ để tham khảo giao diện.
(function () {
  const tplEl = document.getElementById('dc-template');
  const srcEl = document.querySelector('script[data-dc-script]');
  const root = document.getElementById('dc-root');
  const HOLE = /\{\{\s*([\w$.]+)\s*\}\}/g;
  const ONLY = /^\s*\{\{\s*([\w$.]+)\s*\}\}\s*$/;
  let inst;

  class DCLogic {
    constructor(props) { this.props = props || {}; this.state = this.state || {}; }
    setState(patch) { this.state = Object.assign({}, this.state, patch); render(); }
  }

  const lookup = (scope, path) => path.split('.').reduce((o, k) => (o == null ? undefined : o[k]), scope);

  function renderNodes(nodes, scope, parent) {
    for (const n of nodes) {
      if (n.nodeType === 3) {
        parent.appendChild(document.createTextNode(n.nodeValue.replace(HOLE, (_, p) => {
          const v = lookup(scope, p); return v == null ? '' : String(v);
        })));
      } else if (n.nodeType === 1) {
        const tag = n.tagName.toLowerCase();
        if (tag === 'sc-for') {
          const m = ONLY.exec(n.getAttribute('list') || '');
          const list = (m && lookup(scope, m[1])) || [];
          const as = n.getAttribute('as') || 'item';
          list.forEach((item, i) => renderNodes(n.childNodes, Object.assign({}, scope, { [as]: item, $index: i }), parent));
        } else if (tag === 'sc-if') {
          const m = ONLY.exec(n.getAttribute('value') || '');
          if (m && lookup(scope, m[1])) renderNodes(n.childNodes, scope, parent);
        } else {
          const el = document.createElementNS(n.namespaceURI, n.localName);
          for (const a of Array.from(n.attributes)) {
            const name = a.name; const m = ONLY.exec(a.value);
            if (/^on[a-z]+$/.test(name)) {
              const fn = m && lookup(scope, m[1]);
              if (typeof fn === 'function') el.addEventListener(name.slice(2), fn);
            } else if (m) {
              const v = lookup(scope, m[1]);
              if (v === false || v == null) { if (name.startsWith('aria-')) el.setAttribute(name, 'false'); }
              else if (v === true) el.setAttribute(name, name.startsWith('aria-') ? 'true' : '');
              else el.setAttribute(name, String(v));
            } else if (!name.startsWith('hint-')) {
              el.setAttribute(name, a.value.replace(HOLE, (_, p) => { const v = lookup(scope, p); return v == null ? '' : String(v); }));
            }
          }
          renderNodes((n.content || n).childNodes, scope, el.content || el);
          parent.appendChild(el);
        }
      }
    }
  }

  function render() {
    const vals = inst.renderVals ? inst.renderVals() : {};
    const frag = document.createDocumentFragment();
    renderNodes(tplEl.content.childNodes, vals, frag);
    root.replaceChildren(frag);
  }

  const Component = new Function('DCLogic', `${srcEl.textContent}\nreturn Component;`)(DCLogic);
  inst = new Component({});
  render();
})();
