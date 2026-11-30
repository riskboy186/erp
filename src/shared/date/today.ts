// 今天的日期，格式和接口一样：YYYY-MM-DD，按本机时区。新增单据的默认日期、顶栏的日期都用它，页面不自己拼。
export function today(now: Date = new Date()): string {
  const two = (n: number) => String(n).padStart(2, '0')
  return `${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}`
}
