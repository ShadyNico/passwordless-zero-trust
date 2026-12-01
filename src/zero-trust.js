import { BlockList, isIP, isIPv4, SocketAddress } from 'node:net';

const labNetwork = new BlockList();
labNetwork.addSubnet('127.0.0.0', 8, 'ipv4');
labNetwork.addAddress('::1', 'ipv6');

const hourInGuayaquil = new Intl.DateTimeFormat('es-EC', {
  timeZone: 'America/Guayaquil',
  hour: '2-digit',
  hourCycle: 'h23',
});

// Node puede representar una conexión IPv4 como una dirección IPv6 mapeada.
export function canonicalIP(address) {
  const version = isIP(address);
  if (version === 0) return '';
  if (version === 4) return address;
  const ipv6 = new SocketAddress({ address, family: 'ipv6' }).address;
  return ipv6.replace(/^::ffff:(?=\d+\.)/, '');
}

export function authorizeAccess(sessions, token, { address, deviceHeader, at = new Date() }) {
  const session = sessions.get(token);
  if (!session) {
    return {
      status: 401,
      body: { decision: 'REAUTHENTICATE', reason: 'SESSION_REQUIRED', error: 'Inicia sesión con WebAuthn.' },
    };
  }

  const ip = canonicalIP(address);
  const localHour = Number(hourInGuayaquil.format(at));
  const context = {
    networkAllowed: Boolean(ip) && labNetwork.check(ip, isIPv4(ip) ? 'ipv4' : 'ipv6'),
    localHour,
    withinAllowedHours: localHour >= 8 && localHour < 20,
    deviceTrusted: deviceHeader === 'true',
  };

  function revoke(status, reason, error) {
    sessions.delete(token);
    const decision = status === 403 ? 'DENY' : 'REAUTHENTICATE';
    return { status, body: { decision, reason, error, context } };
  }

  if (!context.networkAllowed) {
    return revoke(403, 'NETWORK_NOT_ALLOWED', 'IP fuera de la red del laboratorio. Sesión revocada.');
  }
  if (!context.withinAllowedHours) {
    return revoke(403, 'OUTSIDE_HOURS', 'Acceso fuera de horario (08:00 a 20:00, hora de Guayaquil). Sesión revocada.');
  }
  if (!context.deviceTrusted) {
    return revoke(403, 'DEVICE_UNTRUSTED', 'Dispositivo sin confianza. Sesión revocada.');
  }
  if (ip !== session.ip) {
    return revoke(401, 'IP_CHANGED', 'La IP cambió desde el login. Vuelve a autenticarte con WebAuthn.');
  }
  return { status: 200, body: { decision: 'ALLOW', username: session.username, context } };
}
