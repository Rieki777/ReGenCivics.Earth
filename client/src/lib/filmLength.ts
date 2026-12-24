/** "3:24" as a screen reader should say it: "3 minutes 24 seconds". */
export function lengthInWords(length: string): string {
  const [seconds, minutes = 0, hours = 0] = length.split(":").map(Number).reverse();
  const say = (n: number, unit: string) => (n > 0 ? [`${n} ${unit}${n === 1 ? "" : "s"}`] : []);
  return [...say(hours, "hour"), ...say(minutes, "minute"), ...say(seconds, "second")].join(" ");
}
