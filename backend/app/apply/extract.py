"""Turn a live application page into a list of logical controls.

Radio/checkbox groups and Ashby yes/no button pairs become ONE control carrying the question
text, because the option label ("Yes") says nothing about what is being asked.
"""

from __future__ import annotations

import re
from typing import Any, TypedDict

from playwright.async_api import Page


class Option(TypedDict):
    idx: int
    label: str
    value: str


class Control(TypedDict):
    kind: str  # text | textarea | select | file | date | combobox | radio | checkbox | yesno
    idx: int
    name: str
    label: str
    required: bool
    visible: bool
    options: list[Option]


_TRAILING_MARKS = re.compile(r"[\s*✱]+$")
_SPACES = re.compile(r"\s+")


def clean_label(text: str) -> str:
    return _TRAILING_MARKS.sub("", _SPACES.sub(" ", text or "").strip()).strip()


# Runs in the page. Tags every control it reports with data-zapply-idx so later steps never
# depend on name/id quality.
EXTRACT_JS = r"""
() => {
  document.querySelectorAll('[data-zapply-idx]').forEach(e => e.removeAttribute('data-zapply-idx'));
  let counter = 0;
  const tag = (el) => { el.setAttribute('data-zapply-idx', String(counter)); return counter++; };
  const text = (el) => ((el && (el.innerText || el.textContent)) || '').replace(/\s+/g, ' ').trim();
  const visible = (el) => {
    if (!el.getClientRects().length) return false;
    // react-select keeps an aria-hidden, unfocusable "required" mirror input beside each combobox.
    if (el.getAttribute('aria-hidden') === 'true' && el.tabIndex === -1 && el.type !== 'file') return false;
    const s = getComputedStyle(el);
    return s.visibility !== 'hidden' && s.display !== 'none';
  };
  const CONTROLS = 'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=image]):not([type=reset]), textarea, select';
  const isChoice = (el) => el.type === 'radio' || el.type === 'checkbox';
  const inYesNo = (el) => !!el.closest('[class*="yesno" i]');

  const optionLabel = (el) => {
    if (el.id) {
      const l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (l) return text(l);
    }
    const wrap = el.closest('label');
    if (wrap) return text(wrap);
    return text(el.nextElementSibling) || el.value || '';
  };

  // Question text for a control or a group of controls. Walks up while the container still
  // holds only this group's controls, so a neighbouring question can never be picked up.
  const QUESTION_SELECTORS = [
    'legend',
    '[class*="question-title" i]',
    '[class*="application-label" i] .text',
    '[class*="application-label" i]',
    'label',
    'h1,h2,h3,h4,h5',
  ];
  const questionFor = (members) => {
    const first = members[0];
    let node = first.parentElement;
    for (let depth = 0; node && depth < 6; depth++, node = node.parentElement) {
      const others = [...node.querySelectorAll(CONTROLS)].filter(c => !members.includes(c) && visible(c));
      if (others.length) break;
      for (const sel of QUESTION_SELECTORS) {
        for (const cand of node.querySelectorAll(sel)) {
          if (members.some(m => cand.contains(m))) continue;
          if (cand.querySelector('input[type=radio], input[type=checkbox]')) continue;
          if (!(cand.compareDocumentPosition(first) & Node.DOCUMENT_POSITION_FOLLOWING)) continue;
          const t = text(cand);
          if (t && t.length <= 600) return { text: t, el: cand };
        }
      }
    }
    return { text: '', el: null };
  };

  const singleLabel = (el) => {
    if (el.id) {
      const l = document.querySelector('label[for="' + CSS.escape(el.id) + '"]');
      if (l) return text(l);
    }
    const wrap = el.closest('label');
    if (wrap) return text(wrap);
    const aria = el.getAttribute('aria-label');
    if (aria) return aria.trim();
    const by = el.getAttribute('aria-labelledby');
    if (by) {
      const t = by.split(/\s+/).map(id => text(document.getElementById(id))).join(' ').trim();
      if (t) return t;
    }
    const q = questionFor([el]).text;
    return q || el.getAttribute('placeholder') || el.name || '';
  };

  const looksRequired = (members, qEl, qText) => {
    if (members.some(m => m.required || m.getAttribute('aria-required') === 'true')) return true;
    if (/[*✱]\s*$/.test(qText) || qText.includes('✱')) return true;
    if (qEl && /required/i.test(qEl.className || '')) return true;
    return !!(qEl && qEl.querySelector('[class*="required" i]'));
  };

  const out = [];
  const handled = new Set();

  // Ashby-style yes/no: a button pair plus a hidden mirror checkbox.
  document.querySelectorAll('[class*="yesno" i]').forEach(box => {
    const buttons = [...box.querySelectorAll('button')];
    if (!buttons.length || !visible(box)) return;
    const mirrors = [...box.querySelectorAll('input')];
    mirrors.forEach(i => handled.add(i));
    const q = questionFor([...buttons, ...mirrors]);
    out.push({
      kind: 'yesno', idx: tag(buttons[0]), name: '', label: q.text,
      required: looksRequired([], q.el, q.text), visible: true,
      options: buttons.map(b => ({ idx: b === buttons[0] ? Number(b.getAttribute('data-zapply-idx')) : tag(b), label: text(b), value: b.getAttribute('data-option') || text(b) })),
    });
  });

  const groups = new Map();
  document.querySelectorAll(CONTROLS).forEach(el => {
    if (handled.has(el) || inYesNo(el)) return;
    if (isChoice(el)) {
      const key = el.type + ':' + (el.name || ('#' + out.length + ':' + groups.size));
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(el);
      return;
    }
    const tagName = el.tagName.toLowerCase();
    const type = (el.getAttribute('type') || (tagName === 'textarea' ? 'textarea' : tagName === 'select' ? 'select' : 'text')).toLowerCase();
    let kind = type;
    if (tagName === 'select') kind = 'select';
    else if (tagName === 'textarea') kind = 'textarea';
    else if (el.getAttribute('role') === 'combobox') kind = 'combobox';
    else if (type === 'file') kind = 'file';
    else if (/date/i.test(el.className || '') || /date/i.test(el.getAttribute('placeholder') || '')) kind = 'date';
    else kind = 'text';
    const label = singleLabel(el);
    const q = questionFor([el]);
    const options = tagName === 'select'
      ? [...el.options].map(o => ({ idx: -1, label: (o.textContent || '').trim(), value: o.value }))
      : [];
    out.push({
      kind, idx: tag(el), name: el.name || el.id || '', label,
      required: looksRequired([el], q.el, label), visible: visible(el), options,
    });
  });

  groups.forEach((members) => {
    const q = questionFor(members);
    const fieldset = members[0].closest('fieldset');
    const legend = fieldset && fieldset.querySelector('legend');
    const question = q.text || (legend ? text(legend) : '') || members[0].name || '';
    out.push({
      kind: members[0].type, idx: tag(members[0]), name: members[0].name || '', label: question,
      required: looksRequired(members, q.el, question), visible: members.some(visible),
      options: members.map((m, i) => ({
        idx: i === 0 ? Number(m.getAttribute('data-zapply-idx')) : tag(m),
        label: optionLabel(m), value: m.value,
      })),
    });
  });
  return out;
}
"""


async def extract_controls(page: Page) -> list[Control]:
    raw: list[dict[str, Any]] = await page.evaluate(EXTRACT_JS)
    controls: list[Control] = []
    for item in raw:
        controls.append(
            Control(
                kind=item["kind"],
                idx=item["idx"],
                name=item["name"],
                label=clean_label(item["label"]),
                required=bool(item["required"]),
                visible=bool(item["visible"]),
                options=[
                    Option(idx=o["idx"], label=clean_label(o["label"]), value=o["value"])
                    for o in item["options"]
                ],
            )
        )
    return controls


def selector_for(idx: int) -> str:
    return f'[data-zapply-idx="{idx}"]'
