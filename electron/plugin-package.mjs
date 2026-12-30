import { createHash, verify } from "node:crypto";

const publisher = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA2lBaxy1kkQDsAXZlhio5QFy4PdokRJ7vzV6r3jmkbdk=
-----END PUBLIC KEY-----`;
const header = Buffer.from("RaidFox/Raid/v1\n");
const signatureSize = 64;
const legacy = new Set([
    "657b4d8f58e9c7b8a074d9b49a8ef29f79720410535a1c2e6b75de403f124ff5",
    "c5dc8a0449f2eb7d96050d71d028c7a2b8fd95947bb5e20639fb613c5376ed1c",
]);

// Authenticate both the API identifier and the compressed bytes before unpacking.
export function raidPayload(bytes) {
    if (legacy.has(createHash("sha256").update(bytes).digest("hex"))) return bytes;
    if (!bytes.subarray(0, header.length).equals(header)) throw Error("Unsupported Raid API");
    const data = bytes.subarray(0, -signatureSize);
    if (data.length <= header.length || !verify(null, data, publisher, bytes.subarray(-signatureSize))) {
        throw Error("Invalid Raid signature");
    }
    return data.subarray(header.length);
}
