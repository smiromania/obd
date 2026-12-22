// Loaded first: Bluetooth, serial and crypto.randomUUID only exist on secure pages.
if (!isSecureContext && location.protocol === 'http:') location.replace(location.href.replace(/^http:/, 'https:'))
