'use client';

import React, { useEffect, useState } from 'react';
import { Smartphone, Zap, Check, Copy, X } from 'lucide-react';
import { toast } from 'sonner';
import { Modal, IconButton, TextButton, TextField } from '@/ui/primitives';
import { copyToClipboard } from '@/ui/utils/format';

export function PixelSetupDialog({
  open,
  onClose,
  targetIp = '',
  onSuccess,
}: {
  open: boolean;
  onClose: () => void;
  targetIp?: string;
  onSuccess?: () => void;
}) {
  const [tab, setTab] = useState<'pixel1' | 'modern'>('pixel1');
  const [ip, setIp] = useState(targetIp);
  const [pairingPort, setPairingPort] = useState('');
  const [pairingCode, setPairingCode] = useState('');
  const [connectPort, setConnectPort] = useState('5555');
  const [busy, setBusy] = useState(false);
  const [output, setOutput] = useState('');

  useEffect(() => {
    if (open) {
      setIp(targetIp || '');
      setPairingPort('');
      setPairingCode('');
      setConnectPort('5555');
      setOutput('');
    }
  }, [open, targetIp]);

  const handleUsbTcpip = async () => {
    if (!ip.trim()) {
      toast.warning('Enter device IP');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/theater/photos/pixel/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'usb_tcpip', targetIp: ip.trim() }),
      });
      const d = await res.json();
      const lines = [d.devicesOutput, d.tcpipOutput, d.connectOutput, d.error].filter(Boolean).join('\n');
      setOutput(lines || JSON.stringify(d));
      if (res.ok && d.success !== false) {
        toast.success('Paired');
        onSuccess?.();
      } else {
        toast.error(d.error || 'ADB pairing failed');
      }
    } catch (e: any) {
      toast.error(e?.message || 'Request failed');
    } finally {
      setBusy(false);
    }
  };

  const handlePairCode = async () => {
    const pPort = parseInt(pairingPort.trim(), 10);
    const cPort = parseInt(connectPort.trim(), 10) || 5555;
    if (!ip.trim() || !Number.isFinite(pPort) || !pairingCode.trim()) {
      toast.warning('Enter IP, pairing port, and code');
      return;
    }
    setBusy(true);
    try {
      const res = await fetch('/api/theater/photos/pixel/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'pair_code',
          ip: ip.trim(),
          pairingPort: pPort,
          pairingCode: pairingCode.trim(),
          connectPort: cPort,
        }),
      });
      const d = await res.json();
      setOutput([d.pairOutput, d.connectOutput, d.error].filter(Boolean).join('\n'));
      if (res.ok && d.success !== false) {
        toast.success('Wireless pairing succeeded');
        onSuccess?.();
      } else {
        toast.error(d.error || 'Wireless pairing failed');
      }
    } catch (e: any) {
      toast.error(e?.message || 'Request failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Pixel"
      size="md"
      zIndexClass="z-[360]"
      headerLeft={<Smartphone className="w-6 h-6 text-[#14b8a6]" />}
      footer={<IconButton icon={<X />} title="Close" onClick={onClose} />}
    >
      <div className="space-y-4">
        <div className="grid grid-cols-2 gap-2">
          <TextButton
            active={tab === 'pixel1'}
            onClick={() => {
              setTab('pixel1');
              setOutput('');
            }}
          >
            Pixel 1
          </TextButton>
          <TextButton
            active={tab === 'modern'}
            onClick={() => {
              setTab('modern');
              setOutput('');
            }}
          >
            Pixel 6â€“10
          </TextButton>
        </div>

        <TextField label="IP" value={ip} onChange={(e) => setIp(e.target.value)} placeholder="192.168.1.100" />

        {tab === 'pixel1' ? (
          <div className="space-y-3">
            <div className="flex items-center justify-between gap-2 p-3 rounded-xl bg-[#0b0d10] border border-white/[0.07]">
              <code className="text-sm font-mono text-[#5eead4] truncate">adb tcpip 5555</code>
              <IconButton
                icon={<Copy />}
                title="Copy adb command"
                size="sm"
                onClick={async () => {
                  if (await copyToClipboard('adb tcpip 5555')) toast.success('Copied');
                }}
              />
            </div>
            <div className="flex justify-end">
              <IconButton
                icon={<Zap />}
                title="Enable USB TCP/IP 5555 and connect"
                variant="primary"
                loading={busy}
                onClick={() => void handleUsbTcpip()}
              />
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <TextField
                label="Pair Port"
                value={pairingPort}
                onChange={(e) => setPairingPort(e.target.value)}
                placeholder="37123"
              />
              <TextField
                label="Code"
                value={pairingCode}
                onChange={(e) => setPairingCode(e.target.value)}
                placeholder="123456"
              />
              <TextField
                label="Connect Port"
                value={connectPort}
                onChange={(e) => setConnectPort(e.target.value)}
                placeholder="5555"
              />
            </div>
            <div className="flex justify-end">
              <IconButton
                icon={<Check />}
                title="Pair with wireless debugging code"
                variant="primary"
                loading={busy}
                onClick={() => void handlePairCode()}
              />
            </div>
          </div>
        )}

        {output && (
          <pre className="p-3 rounded-xl bg-[#0b0d10] border border-white/[0.07] text-sm font-mono text-[#cbd4e1] whitespace-pre-wrap max-h-48 overflow-y-auto">
            {output}
          </pre>
        )}
      </div>
    </Modal>
  );
}
