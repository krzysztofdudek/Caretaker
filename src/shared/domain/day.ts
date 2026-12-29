/** A day that is not today, as it is said of an hour to come: "2 April 2031". */
export const longDay = (at: number, zone: string): string =>
  new Intl.DateTimeFormat('en-GB', { timeZone: zone, day: 'numeric', month: 'long', year: 'numeric' }).format(at);
