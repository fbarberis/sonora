import dgram from 'node:dgram';
import { EventEmitter } from 'node:events';

export interface DiscoveredDevice {
  id: string;
  name: string;
  type: 'cast' | 'dlna';
  host: string;
  port: number;
  location?: string; // SSDP XML description URL for DLNA
}

/**
 * Lightweight mDNS (Chromecast) and SSDP (DLNA/UPnP MediaRenderer) LAN discovery.
 */
export class NetworkDeviceDiscovery extends EventEmitter {
  private bonjour: any = null;
  private browser: any = null;
  private ssdpSocket: dgram.Socket | null = null;
  private devices = new Map<string, DiscoveredDevice>();
  private started = false;

  public async start(): Promise<void> {
    if (this.started) return;
    this.started = true;

    // 1. Chromecast via bonjour-service (_googlecast._tcp)
    try {
      const { Bonjour } = await import('bonjour-service');
      this.bonjour = new Bonjour();
      this.browser = this.bonjour.find({ type: 'googlecast' }, (service: any) => {
        const host = (service.addresses && service.addresses.find((a: string) => a.includes('.'))) || service.host;
        if (!host) return;
        const friendly = service.txt?.fn || service.name || `Chromecast (${host})`;
        const id = `cast:${service.txt?.id || host}`;
        const dev: DiscoveredDevice = {
          id,
          name: friendly,
          type: 'cast',
          host,
          port: service.port || 8009,
        };
        if (!this.devices.has(id)) {
          this.devices.set(id, dev);
          this.emit('discovered', dev);
        }
      });
    } catch {
      // mDNS unavailable — continue gracefully
    }

    // 2. DLNA / UPnP MediaRenderer via SSDP M-SEARCH
    try {
      const sock = dgram.createSocket({ type: 'udp4', reuseAddr: true });
      this.ssdpSocket = sock;
      sock.on('message', async (msg, rinfo) => {
        const text = msg.toString('utf8');
        if (!/MediaRenderer/i.test(text)) return;
        const locMatch = text.match(/LOCATION:\s*(http[^\r\n]+)/i);
        const usnMatch = text.match(/USN:\s*([^\r\n]+)/i);
        if (!locMatch) return;
        const location = locMatch[1].trim();
        const id = `dlna:${(usnMatch?.[1] || rinfo.address).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 48)}`;
        if (this.devices.has(id)) return;

        let name = `DLNA (${rinfo.address})`;
        try {
          const res = await fetch(location, { signal: AbortSignal.timeout(3000) });
          if (res.ok) {
            const xml = await res.text();
            const fnMatch = xml.match(/<friendlyName>([^<]+)<\/friendlyName>/i);
            if (fnMatch) name = fnMatch[1].trim();
          }
        } catch {
          // ignore
        }

        const dev: DiscoveredDevice = {
          id,
          name,
          type: 'dlna',
          host: rinfo.address,
          port: rinfo.port,
          location,
        };
        this.devices.set(id, dev);
        this.emit('discovered', dev);
      });
      sock.on('error', () => {
        // ignore socket errors on restricted interfaces
      });
      sock.bind(() => {
        const query = Buffer.from(
          [
            'M-SEARCH * HTTP/1.1',
            'HOST: 239.255.255.250:1900',
            'MAN: "ssdp:discover"',
            'MX: 2',
            'ST: urn:schemas-upnp-org:device:MediaRenderer:1',
            '',
            '',
          ].join('\r\n')
        );
        try {
          sock.send(query, 1900, '239.255.255.250');
        } catch {
          // ignore
        }
      });
    } catch {
      // SSDP unavailable
    }
  }

  public list(): DiscoveredDevice[] {
    return Array.from(this.devices.values());
  }

  public stop(): void {
    this.started = false;
    try {
      this.browser?.stop();
      this.bonjour?.destroy();
    } catch {
      // ignore
    }
    try {
      this.ssdpSocket?.close();
    } catch {
      // ignore
    }
    this.browser = null;
    this.bonjour = null;
    this.ssdpSocket = null;
  }
}
