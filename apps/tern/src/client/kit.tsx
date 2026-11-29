// How Tern draws the game: cards in a grid, or round tokens on a wheel.
import type { GameKit, LookKit } from '../../../../common/client/kit.ts';
import { lookById } from '../../../../common/client/logic/looks.ts';
import { CardView } from './CardView.tsx';
import { NodeView } from './NodeView.tsx';
import {
  CardsPlayArea,
  CardsPreview,
  WheelPlayArea,
  WheelPreview,
} from './TernLooks.tsx';
import { WheelFigure } from './WheelFigure.tsx';

const CARDS: LookKit = {
  look: lookById('cards'),
  Item: CardView,
  PlayArea: CardsPlayArea,
  showsOwnTimer: false,
  Preview: CardsPreview,
};

const WHEEL: LookKit = {
  look: lookById('wheel'),
  Item: NodeView,
  PlayArea: WheelPlayArea,
  showsOwnTimer: true,
  Figure: WheelFigure,
  Preview: WheelPreview,
  rulesNote: (app) =>
    `Every ${app.match} you find draws a triangle between its three tokens, and the triangles stay.`,
};

export const TERN_KIT: GameKit = { looks: [CARDS, WHEEL] };
