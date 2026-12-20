'use strict';

// Measure the rendered labels at each candidate width. The same number of
// options can occupy very different heights across languages and themes.
function fitColumns(list) {
  const view = list.ownerDocument.defaultView;
  const content = list.closest('.modal-content');
  const chrome = content ? content.offsetHeight - list.parentElement.offsetHeight : 130;
  const available = Math.max(60, view.innerHeight - Math.max(chrome, 120) - 72);
  if (content) list.parentElement.style.height = available + 'px';
  const limit = Math.min(4, Math.max(1, Math.floor((list.offsetWidth + 16) / 132)));
  const scroll = list.scrollTop;
  list.style.maxHeight = available + 'px';
  if (list.nextElementSibling) list.nextElementSibling.style.maxHeight = available + 'px';
  for (let columns = 1; columns <= limit; columns++) {
    list.firstElementChild.style.columnCount = String(columns);
    if (list.scrollHeight <= list.clientHeight && list.scrollWidth <= list.clientWidth) break;
  }
  list.scrollTop = scroll;
}

// Independent groups need separate radio names. Use the Vortex modal and
// the same themed controls as the built-in question dialog.
function register(context, choose, t) {
  const React = require('react');
  const { Modal, util, ZoomableImage } = require('vortex-api');
  const { Button, Radio } = require('react-bootstrap');
  if (!React.Component || !Modal || !Radio || !Button) return;
  const h = React.createElement;
  const queue = [];
  let mounted;
  function heading({ kind, slot, file }) {
    return kind === 'set' ? t('Armour set to replace') : kind === 'weapon' ? t('Weapon')
      : slot === 'hd' ? t('Headwear') : slot === 'bd' ? t('Chest attire')
      : slot === 'am' ? t('Handwear') : slot === 'lg' ? t('Legwear')
      : kind === 'armour' ? t('Armour') : file || t('Variant group');
  }
  class VariantDialog extends React.Component {
    constructor(props) {
      super(props);
      this.state = { answers: [] };
      this.observe = list => {
        this.observer?.disconnect();
        if (!list) return;
        const view = list.ownerDocument.defaultView;
        const dialog = list.closest('.modal-dialog');
        if (dialog) dialog.style.width = 'min(94vw, 1180px)';
        this.observer = new view.ResizeObserver(() => fitColumns(list));
        this.observer.observe(list.ownerDocument.documentElement);
        this.observer.observe(list);
        this.observer.observe(list.firstElementChild);
        fitColumns(list);
      };
    }
    componentDidMount() {
      mounted = this;
      choose.multiple = (questions, details, dir) => new Promise((resolve, reject) => {
        const download = require('./variant-details').downloadInfo(context.api.getState(), dir);
        queue.push({ questions, details, download, resolve, reject });
        if (queue.length === 1) this.next();
      });
    }
    componentWillUnmount() {
      if (mounted !== this) return;
      mounted = undefined;
      delete choose.multiple;
      for (const request of queue.splice(0)) request.reject(new util.UserCanceled());
    }
    next() {
      this.setState({ answers: queue[0]?.questions.map(q => q.options[0]) || [], preview: undefined });
    }
    finish(request, install) {
      if (queue[0] !== request) return;
      queue.shift();
      if (install) request.resolve(this.state.answers);
      else request.reject(new util.UserCanceled());
      this.next();
    }
    render() {
      const request = queue[0];
      if (!request) return null;
      const cancel = () => this.finish(request, false);
      const current = this.state.preview ?? request.questions[0].options[0];
      const info = request.details(current);
      const image = info.image || request.download.cover;
      const description = info.description || request.download.description;
      const preview = name => {
        if (name !== current) this.setState({ preview: name });
      };
      const groups = request.questions.map((q, i) => {
        const label = (i + 1) + '. ' + heading(q);
        if (q.kind === 'transmog') {
          if (i % 2) return null;
          return h('div', { key: i, style: { breakInside: 'avoid', paddingBottom: 14 } },
            h('strong', null, heading(q)),
            h('div', { style: { display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(min(200px,100%),1fr))', gap: 8 } },
              [i, i + 1].map(n => h('label', { key: n, style: { minWidth: 0 } }, request.questions[n].label,
                h('select', { className: 'form-control', value: this.state.answers[n],
                  'aria-label': heading(q) + ' · ' + request.questions[n].label,
                  onFocus: () => preview(this.state.answers[n]),
                  onChange: event => {
                    const name = event.target.value;
                    this.setState(({ answers }) => ({
                      preview: name, answers: answers.map((old, j) => n === j ? name : old),
                    }));
                  },
                }, q.options.map(name => h('option', { key: name, value: name }, name)))))));
        }
        return h('div', { key: i, role: 'radiogroup', 'aria-label': label,
          style: { minWidth: 0, overflowWrap: 'anywhere', paddingBottom: 10 } },
          h('strong', { style: { display: 'block', breakAfter: 'avoid' } }, label),
          h('div', null,
            q.options.map(name => h(Radio, {
              style: { breakInside: 'avoid', whiteSpace: 'normal' },
              key: name, name: 'bloodborne-variant-' + i, checked: this.state.answers[i] === name,
              onMouseEnter: () => preview(name),
              onFocus: () => preview(name),
              onChange: () => this.setState(({ answers }) => ({
                preview: name,
                answers: answers.map((old, n) => n === i ? name : old),
              })),
            }, h('span', { onMouseEnter: () => preview(name) }, name || t('Archive root'))))));
      });
      const details = h('div', { key: 'preview:' + current, role: 'region', 'aria-label': t('Variant details'),
        style: { overflowY: 'auto', overflowWrap: 'anywhere', minWidth: 0, maxHeight: '60vh' } },
        h('h4', { style: { marginTop: 0 } }, current || t('Archive root')),
        image && this.state.failed !== image && h('div', {
          onErrorCapture: () => this.setState({ failed: image }),
          onLoadCapture: event => {
            const { naturalWidth, naturalHeight } = event.target;
            if (naturalHeight && naturalWidth && event.currentTarget.contains(event.target))
              event.currentTarget.style.aspectRatio = naturalWidth + ' / ' + naturalHeight;
          },
          style: { position: 'relative', aspectRatio: '16 / 9', maxHeight: 'min(29vh, 260px)' },
        }, h(ZoomableImage, { url: image, className: 'installer-image', overlayClass: 'installer-zoom' })),
        image && !info.image && this.state.failed !== image && h('small', null, t('Mod cover')),
        description && h('p', { style: { whiteSpace: 'pre-wrap', marginTop: 8 } }, description),
        h('br'),
        h('strong', null, request.questions[0].kind === 'transmog' ? t('Variant details')
          : t('Files in this option') + ' (' + info.files.length + ')'),
        ...info.files.slice(0, 40).map(file => h('div', { key: file }, file)),
        info.files.length > 40 && h('details', null,
          h('summary', { style: { cursor: 'pointer' } }, t('Show remaining files')),
          info.files.slice(40).map(file => h('div', { key: file }, file))));
      const { answers } = this.state;
      const incomplete = request.questions[0].kind === 'transmog' &&
        (!answers.some((a, i) => a !== request.questions[i].options[0]) ||
          answers.some((a, i) => i % 2 === 0 && (a === request.questions[i].options[0]
            ? answers[i + 1] !== a : answers[i + 1] === a || answers[i + 1] === request.questions[i].options[0])));
      return h(Modal, { show: true, onHide: cancel, backdrop: 'static', bsSize: 'large',
        className: 'common-dialog-regular', id: 'bloodborne-variants' },
        h(Modal.Header, null, h(Modal.Title, null, t('Choose mod variants'),
          request.download.title && ' · ' + request.download.title)),
        h(Modal.Body, null, h('div', { style: { display: 'grid', alignItems: 'start',
          gridTemplateColumns: 'minmax(0, 3fr) minmax(0, 2fr)', gap: 18, height: '60vh' } },
          h('div', { key: 'choices:' + request.questions[0].options[0], ref: this.observe, style: { overflowY: 'auto', maxHeight: '60vh' } },
            h('div', { style: { columnGap: 16 } }, groups)), details)),
        h(Modal.Footer, null,
          h(Button, { onClick: cancel }, t('Cancel')),
          h(Button, { bsStyle: 'primary', disabled: incomplete, onClick: () => this.finish(request, true) }, t('Install'))));
    }
  }
  context.registerDialog('bloodborne-variants', VariantDialog);
}
module.exports = { register, fitColumns };
