// 中文数字：房间序号（壹贰叁…）与数量（十二、三十三…）。
// 文案里的数量都是算出来的，数据变了不用改字。

const D = ['零', '一', '二', '三', '四', '五', '六', '七', '八', '九'];

/** 序号：壹 贰 叁 …（超过 16 之后退回阿拉伯数字）。 */
export const CN_IDX = ['壹', '贰', '叁', '肆', '伍', '陆', '柒', '捌', '玖', '拾', '拾壹', '拾贰', '拾叁', '拾肆', '拾伍', '拾陆'];

/** 数量：十、十二、三十三、一百零五；超过 999 退回阿拉伯数字。 */
export function cnCount(n) {
  n = Math.round(Number(n) || 0);
  if (n < 0 || n > 999) return String(n);
  if (n < 10) return D[n];
  if (n < 20) return '十' + (n % 10 ? D[n % 10] : '');
  if (n < 100) return D[Math.floor(n / 10)] + '十' + (n % 10 ? D[n % 10] : '');
  const h = Math.floor(n / 100), r = n % 100;
  if (r === 0) return D[h] + '百';
  if (r < 10) return D[h] + '百零' + D[r];
  return D[h] + '百' + D[Math.floor(r / 10)] + '十' + (r % 10 ? D[r % 10] : '');
}
