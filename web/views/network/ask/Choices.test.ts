import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { expect, it } from 'vitest';
import { Choices } from './Choices.tsx';

it('stands two pieces of gear from the library on the shelf, with every lead in a port', () => {
  const page = renderToStaticMarkup(createElement(Choices, { onChoose: () => {} }));
  const [gateway, sw] = page.split('</svg>').map((x) => x.match(/data-light="good"/g)?.length ?? 0);
  expect({ gateway, sw }).toEqual({ gateway: 3, sw: 14 });
});
