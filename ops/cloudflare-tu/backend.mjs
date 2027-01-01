// Only this named Durable Object can reach the TU container. Never retry a
// forwarded POST, even on a disconnect. Probe readiness before touching its body.
export function backend(container, env, pause = () => scheduler.wait(300)) {
  let starting;
  let ready = false;
  async function connect() {
    if (!container.running) {
      ready = false;
      container.start({
        image: container.images.tu,
        instance: 'standard-1',
        enableInternet: true,
        env: {
          DATABASE_URL: env.TU_DATABASE_URL,
          JWT_SECRET: env.TU_JWT_SECRET,
          WEB_ORIGIN: env.TU_ORIGIN,
          CORS_ORIGINS: env.TU_ORIGIN,
        },
      });
    }
    await container.setInactivityTimeout(5 * 60 * 1000);
    const port = container.getTcpPort(8080);
    const deadline = Date.now() + 30000;
    for (let attempt = 0; attempt < 90 && Date.now() < deadline; attempt++) {
      try {
        const probe = await port.fetch('http://container/health', {
          signal: AbortSignal.timeout(1500),
        });
        await probe.body?.cancel();
        if (probe.ok) {
          ready = true;
          return;
        }
      } catch {
        // Nest may still be waiting for its first PostgreSQL connection.
      }
      await pause();
    }
    throw Error('Layanan TU belum siap.');
  }

  return async function forward(request) {
    if (!ready || !container.running) {
      starting ??= connect().finally(() => {
        starting = undefined;
      });
      await starting;
    }
    const target = new URL(request.url);
    target.protocol = 'http:';
    target.host = 'container';
    target.port = '';
    const forwarded = new Request(target, request);
    forwarded.headers.delete('host');
    try {
      return await container.getTcpPort(8080).fetch(forwarded);
    } catch (error) {
      ready = false;
      throw error;
    }
  };
}
