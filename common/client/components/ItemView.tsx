import { useLook } from '../hooks/useLook.ts';
import { lookKitById, useKit } from '../kit.ts';
import type { ItemProps } from '../kit.ts';

/**
 * One item drawn on its own at any size, in the active look. Mini items, split rows, the tutorial
 * and the examples all use it. A round face fills a square, so the frame around it should clip
 * it to a circle (see `Look.round`).
 */
export const ItemView = (props: ItemProps) => {
  const { look } = useLook();
  const { Item } = lookKitById(useKit(), look.id);
  return <Item {...props} />;
};
