import { NextResponse } from 'next/server';
import eventEmitter from '@/lib/eventEmitter';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/auth';

// Force Edge or Node runtime depending on what works best for SSE.
// For SSE in Next.js App Router, dynamic = 'force-dynamic' is crucial.
export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const session = await getServerSession(authOptions);
  if (!session) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  let responseStream = new TransformStream();
  const writer = responseStream.writable.getWriter();
  const encoder = new TextEncoder();

  let isCleanedUp = false;
  const cleanup = () => {
    if (isCleanedUp) return;
    isCleanedUp = true;
    clearInterval(keepAliveInterval);
    eventEmitter.off('task_update', onTaskUpdate);
    eventEmitter.off('global_update', onGlobalUpdate);
    writer.close().catch(() => {});
  };

  // Helper function to send SSE events
  const sendEvent = async (event: string, data: any) => {
    if (isCleanedUp) return;
    try {
      await writer.write(
        encoder.encode(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`)
      );
    } catch (e) {
      // If writing fails, the client disconnected. We must clean up to prevent memory leaks.
      cleanup();
    }
  };

  // Initial ping to establish connection
  sendEvent('connected', { message: 'SSE Connection Established' });

  // Listeners
  const onTaskUpdate = (data: any) => {
    sendEvent('task_update', data);
  };

  const onGlobalUpdate = () => {
    sendEvent('global_update', { timestamp: Date.now() });
  };

  // Attach listeners
  eventEmitter.on('task_update', onTaskUpdate);
  eventEmitter.on('global_update', onGlobalUpdate);

  // Keep-alive ping every 30 seconds to prevent connection drops (e.g., from NGINX/Cloudflare)
  const keepAliveInterval = setInterval(() => {
    sendEvent('ping', { timestamp: Date.now() });
  }, 30000);

  // Clean up on disconnect
  req.signal.addEventListener('abort', cleanup);

  return new NextResponse(responseStream.readable, {
    headers: {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      // Required for CORS if frontend is on different domain
      'Access-Control-Allow-Origin': '*',
    },
  });
}
