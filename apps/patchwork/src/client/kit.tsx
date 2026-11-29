// How Patchwork draws the game: quilt patches on a table, sewn row by row into a quilt.
import type { GameKit } from '../../../../common/client/kit.ts';
import { QUILT_LOOK } from '../../../../common/client/logic/looks.ts';
import {
  PatchItem,
  PatchworkFigure,
  PatchworkPlayArea,
  PatchworkPreview,
  PatchworkRecord,
} from './PatchworkPlayArea.tsx';

export const PATCHWORK_KIT: GameKit = {
  looks: [
    {
      look: QUILT_LOOK,
      Item: PatchItem,
      PlayArea: PatchworkPlayArea,
      showsOwnTimer: false,
      Figure: PatchworkFigure,
      Record: PatchworkRecord,
      Preview: PatchworkPreview,
      rulesNote: (app) =>
        `Every ${app.match} you find is sewn into the quilt, and the patches stay on the table.`,
    },
  ],
};
