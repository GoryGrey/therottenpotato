/* Global UI behaviour. No framework, no tracking, no third-party calls. */
(function () {
  'use strict';

  var KEY = 'rp-compare';
  var MAX = 4;

  function read() {
    try {
      var raw = window.localStorage.getItem(KEY);
      var parsed = raw ? JSON.parse(raw) : [];
      return Array.isArray(parsed) ? parsed.filter(function (s) { return typeof s === 'string'; }) : [];
    } catch (error) {
      return [];
    }
  }

  function write(list) {
    try {
      window.localStorage.setItem(KEY, JSON.stringify(list));
    } catch (error) {
      /* storage disabled: compare selection is best-effort */
    }
    render(list);
  }

  function render(list) {
    var count = document.querySelector('[data-compare-count]');
    if (count) {
      count.textContent = String(list.length);
      count.hidden = list.length === 0;
    }
    var buttons = document.querySelectorAll('[data-compare-add]');
    Array.prototype.forEach.call(buttons, function (button) {
      var slug = button.getAttribute('data-compare-add');
      var active = list.indexOf(slug) !== -1;
      button.setAttribute('aria-pressed', active ? 'true' : 'false');
      if (button.hasAttribute('data-compare-label')) {
        button.textContent = active ? 'Remove from comparison' : 'Add to comparison';
      }
      button.classList.toggle('is-selected', active);
    });
    var tray = document.querySelector('[data-compare-tray]');
    if (!tray) return;
    if (list.length === 0) {
      tray.hidden = true;
      return;
    }
    tray.hidden = false;
    var names = tray.querySelector('[data-compare-names]');
    if (names) names.textContent = list.join(' · ');
    var go = tray.querySelector('[data-compare-go]');
    if (go) go.setAttribute('href', '/compare?products=' + encodeURIComponent(list.join(',')));
    var clear = tray.querySelector('[data-compare-clear]');
    if (clear) clear.hidden = false;
  }

  document.addEventListener('click', function (event) {
    var target = event.target;
    if (!(target instanceof Element)) return;
    var add = target.closest('[data-compare-add]');
    if (add) {
      event.preventDefault();
      var slug = add.getAttribute('data-compare-add');
      if (!slug) return;
      var list = read();
      var index = list.indexOf(slug);
      if (index === -1) {
        if (list.length >= MAX) {
          list.shift();
        }
        list.push(slug);
      } else {
        list.splice(index, 1);
      }
      write(list);
      return;
    }
    var clearButton = target.closest('[data-compare-clear]');
    if (clearButton) {
      event.preventDefault();
      write([]);
    }
  });

  render(read());
})();
