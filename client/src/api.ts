export type User = { id: string; name: string; email: string; acceptedLegalVersion: string | null; isOperator: boolean };
export type Auction = {
  id: string; sellerId: string; sellerName: string; title: string; description: string; imageUrl: string; isDemo: boolean;
  startingPriceCents: number; minimumIncrementCents: number; currentHighestBidCents: number | null;
  minimumNextBidCents: number; highestBidderId: string | null; winnerName: string | null;
  status: 'active' | 'closed'; createdAt: string; endsAt: string; closedAt: string | null;
};
export type Bid = { id: string; bidderId: string; bidderName: string; amountCents: number; createdAt: string };
export type BidEvent = { auctionId: string; bid: Bid; currentHighestBidCents: number; minimumNextBidCents: number };

export async function api<T>(path: string, options: RequestInit = {}): Promise<T> {
  const response = await fetch(`/api${path}`, { credentials: 'include', ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers } });
  if (response.status === 204) return undefined as T;
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Request failed.');
  return result as T;
}

export const usd = (cents: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(cents / 100);
export const dateTime = (date: string) => new Intl.DateTimeFormat(undefined, { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(date));
export function remaining(endsAt: string, now: number) {
  const seconds = Math.max(0, Math.ceil((new Date(endsAt).getTime() - now) / 1000));
  if (!seconds) return 'Ended';
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor(seconds % 86400 / 3600);
  const minutes = Math.floor(seconds % 3600 / 60);
  const secs = seconds % 60;
  return days ? `${days}d ${hours}h left` : hours ? `${hours}h ${minutes}m left` : `${minutes}m ${secs}s left`;
}
