export function getVideoIceServers(): RTCIceServer[] {
  const servers: RTCIceServer[] = [
    { urls: "stun:stun.l.google.com:19302" },
  ];
  const turnUrls = process.env.NEXT_PUBLIC_TURN_URL
    ?.split(",")
    .map((url) => url.trim())
    .filter(Boolean);

  if (turnUrls?.length) {
    const username = process.env.NEXT_PUBLIC_TURN_USERNAME?.trim();
    const credential = process.env.NEXT_PUBLIC_TURN_CREDENTIAL?.trim();
    servers.push({
      urls: turnUrls,
      ...(username ? { username } : {}),
      ...(credential ? { credential } : {}),
    });
  }

  return servers;
}

export async function createVideoIceRestartOffer(
  peerConnection: RTCPeerConnection,
): Promise<RTCSessionDescriptionInit> {
  if (peerConnection.signalingState !== "stable") {
    throw new Error(
      `Cannot restart video ICE while signaling is ${peerConnection.signalingState}.`,
    );
  }

  peerConnection.restartIce();
  const offer = await peerConnection.createOffer({ iceRestart: true });
  await peerConnection.setLocalDescription(offer);
  if (!peerConnection.localDescription) {
    throw new Error("The video ICE restart did not produce a local description.");
  }

  return peerConnection.localDescription.toJSON();
}
