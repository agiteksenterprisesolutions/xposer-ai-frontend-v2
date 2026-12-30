// QA fixes from 30 Dec 2026 (XPAI-229, XPAI-111): credentials read left to
// right on a right-to-left page, free text follows its content, and a
// loading button keeps keyboard focus. Rendered to markup: no DOM here.
import { describe, it, expect, vi } from 'vitest';
import { renderToStaticMarkup } from 'react-dom/server';
import CredentialValue from '../reports/CredentialValue';
import Input, { Textarea } from '../ui/Input';
import Button from '../ui/Button';

// Made-up values: never a real report's.
const PASSWORD = 'Ab3dEfg^';
const NUMBER = '12345678';

describe('credentials on a right-to-left page', () => {
  it('isolates the value left to right, exactly as stored', () => {
    const html = renderToStaticMarkup(
      <div dir="rtl" lang="ar">
        <CredentialValue value={PASSWORD} />
        <CredentialValue value={NUMBER} />
      </div>,
    );
    expect(html).toContain(`<bdi dir="ltr" translate="no">${PASSWORD}</bdi>`);
    expect(html).toContain(`<bdi dir="ltr" translate="no">${NUMBER}</bdi>`);
    // No invisible bidi controls are added around the value.
    expect(html).not.toMatch(/[\u200E\u200F\u202A-\u202E\u2066-\u2069]/);
  });

  it('types a password left to right, also while it is shown as text', () => {
    expect(renderToStaticMarkup(<Input type="password" label="Password" value="" onChange={() => {}} />)).toContain('dir="ltr"');
    expect(renderToStaticMarkup(<Input type="text" dir="ltr" label="Password" value={PASSWORD} onChange={() => {}} />)).toContain('dir="ltr"');
  });
});

describe('free-text direction', () => {
  it('follows the content once typed', () => {
    expect(renderToStaticMarkup(<Input label="Title" value="Bribe paid." onChange={() => {}} />)).toContain('dir="auto"');
    expect(renderToStaticMarkup(<Textarea label="Details" value="It happened." onChange={() => {}} />)).toContain('dir="auto"');
  });

  it('follows an English placeholder while empty', () => {
    const html = renderToStaticMarkup(<Input label="Ref" placeholder="If yes, what was the earlier reference?" value="" onChange={() => {}} />);
    expect(html).toContain('dir="ltr"');
  });

  it('leaves dates and numbers on the page direction', () => {
    expect(renderToStaticMarkup(<Input type="date" label="Date" value="" onChange={() => {}} />)).not.toContain('dir=');
    expect(renderToStaticMarkup(<Input type="number" label="Amount" value="3" onChange={() => {}} />)).not.toContain('dir=');
  });
});

describe('"Save step" keeps focus while saving', () => {
  const render = (props) => Button.render({ children: 'Save step', ...props }, null);

  it('stays focusable: aria-disabled and busy, never disabled', () => {
    const html = renderToStaticMarkup(<Button isLoading disabled>Save step</Button>);
    expect(html).not.toMatch(/\sdisabled=""/);
    expect(html).toContain('aria-disabled="true"');
    expect(html).toContain('aria-busy="true"');
  });

  it('ignores a second press while saving', () => {
    const onClick = vi.fn();
    const event = { preventDefault: vi.fn() };
    render({ isLoading: true, onClick }).props.onClick(event);
    expect(onClick).not.toHaveBeenCalled();
    expect(event.preventDefault).toHaveBeenCalled();
  });

  it('works as before when not loading', () => {
    const onClick = vi.fn();
    render({ onClick }).props.onClick({ preventDefault: vi.fn() });
    expect(onClick).toHaveBeenCalledTimes(1);
    expect(renderToStaticMarkup(<Button disabled>Save step</Button>)).toMatch(/\sdisabled=""/);
  });
});
