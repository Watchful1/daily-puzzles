// How Patchwork draws the game: quilt patches on a table, sewn row by row into a quilt.
import type { GameKit } from '../../../../common/client/kit.ts';
import { QUILT_LOOK } from '../../../../common/client/logic/looks.ts';
import {
  PatchItem,
  PatchworkFigure,
  PatchworkHero,
  PatchworkPlayArea,
  PatchworkPreview,
  PatternPicker,
  QUILT_FINISH_MS,
} from './PatchworkPlayArea.tsx';
import { PatchworkCollection, PatchworkRecord } from './QuiltHistory.tsx';

export const PATCHWORK_KIT: GameKit = {
  looks: [
    {
      look: QUILT_LOOK,
      Item: PatchItem,
      PlayArea: PatchworkPlayArea,
      showsOwnTimer: false,
      machineSounds: true,
      finishMs: QUILT_FINISH_MS,
      Hero: PatchworkHero,
      Figure: PatchworkFigure,
      Record: PatchworkRecord,
      collection: { name: 'Quilts', View: PatchworkCollection },
      AdminTools: PatternPicker,
      Preview: PatchworkPreview,
      rulesNote: (app) =>
        `Every ${app.match} you find is sewn into the quilt, and the patches stay on the table.`,
    },
  ],
};
