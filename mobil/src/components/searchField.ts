import { radius } from '../theme';

/**
 * Arama kutusunun (Paper `TextInput mode="outlined"`) çerçeve köşesi — ekrandaki kartlar,
 * satırlar ve şeritlerle AYNI yarıçap (`radius.md`). Paper'ın MD3 varsayılanı 4 dp'dir ve
 * kartların yanında sivri durur. `outlineStyle` hem normal hem ODAK çerçevesine uygulanır;
 * yükseklik ve dokunma alanı değişmez. Kullanım: `<TextInput outlineStyle={searchOutlineStyle} … />`.
 */
export const searchOutlineStyle = { borderRadius: radius.md } as const;
