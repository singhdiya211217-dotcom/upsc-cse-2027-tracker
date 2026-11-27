import { createTRPCClient, httpBatchLink } from '@trpc/client';
import { createTRPCContext } from '@trpc/tanstack-react-query';
import type { AppRouter } from '@upsc/server';
import type { BackendInfo } from './backend';

export const { TRPCProvider, useTRPC } = createTRPCContext<AppRouter>();

export function makeTrpcClient(info: BackendInfo) {
  return createTRPCClient<AppRouter>({
    links: [
      httpBatchLink({
        url: info.url,
        headers: () => ({ 'x-upsc-token': info.token }),
      }),
    ],
  });
}
