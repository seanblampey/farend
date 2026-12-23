// The net-snmp package comes without types. Only the parts Farend uses are described: the reading half for the
// scanner, and the agent half for the pretend switch in test/sim. There is deliberately no `set` here.
declare module 'net-snmp' {
  import type { RemoteInfo, Socket, SocketType } from 'node:dgram';
  import type { EventEmitter } from 'node:events';

  export type Varbind = { oid: string; type: number; value: unknown };
  export type User = { name: string; level: number; authProtocol?: number; authKey?: string; privProtocol?: number; privKey?: string };
  export type SocketMaker = { createSocket(type: SocketType): Socket };

  export type SessionOptions = {
    version?: number;
    port?: number;
    timeout?: number;
    retries?: number;
    backoff?: number;
    transport?: SocketType;
    context?: string;
    dgramModule?: SocketMaker;
  };

  export interface Session extends EventEmitter {
    get(oids: string[], done: (error: Error | null, varbinds: Varbind[]) => void): void;
    getNext(oids: string[], done: (error: Error | null, varbinds: Varbind[]) => void): void;
    /** With no non-repeaters, `rows` holds one list for each address asked about. */
    getBulk(oids: string[], nonRepeaters: number, maxRepetitions: number, done: (error: Error | null, rows: Varbind[][]) => void): void;
    close(): void;
  }

  export type Pdu = {
    type: number;
    id: number;
    varbinds: Varbind[];
    errorStatus: number;
    errorIndex: number;
    nonRepeaters?: number;
    maxRepetitions?: number;
    contextName?: string;
    getResponsePduForRequest(): Pdu;
  };
  export type Message = { version: number; community?: string; pdu: Pdu };
  type Answer = (socket: Socket, message: Message, from: RemoteInfo) => void;

  export interface Agent {
    getAuthorizer(): { addCommunity(name: string): void; addUser(user: User): void };
    getRequest: Answer;
    getNextRequest: Answer;
    getBulkRequest: Answer;
    setRequest: Answer;
    /** Where version 3 requests with a context name arrive. */
    onProxyRequest: Answer;
    sendResponse(socket: Socket, to: RemoteInfo, request: Message, response: Pdu): void;
    close(): void;
  }

  type Engine = { engineID: Buffer; engineBoots: number; engineTime: number };
  export type Privacy = {
    encryptPdu(pdu: Buffer, privProtocol: number, privKey: string, authProtocol: number, engine: Engine): { encryptedPdu: Buffer; msgPrivacyParameters: Buffer };
    decryptPdu(pdu: Buffer, privProtocol: number, salt: Buffer, privKey: string, authProtocol: number, engine: Engine): Buffer;
  };

  const snmp: {
    Version1: number;
    Version2c: number;
    Version3: number;
    ObjectType: Record<string, number>;
    PduType: Record<string, number>;
    ErrorStatus: Record<string, number>;
    SecurityLevel: { noAuthNoPriv: number; authNoPriv: number; authPriv: number };
    AuthProtocols: Record<string, number>;
    PrivProtocols: Record<string, number>;
    ResponseInvalidCode: Record<string, number>;
    RequestTimedOutError: new (message: string) => Error;
    RequestFailedError: new (message: string, status: number) => Error & { status: number };
    ResponseInvalidError: new (message: string, code: number) => Error & { code: number };
    Authentication: { passwordToKey(authProtocol: number, password: string, engineID: Buffer): Buffer };
    Encryption: { algorithms: Record<number, Privacy> };
    createSession(target: string, community: string, options: SessionOptions): Session;
    createV3Session(target: string, user: User, options: SessionOptions): Session;
    createAgent(options: { port: number; address: string; dgramModule?: SocketMaker }, done: (error: Error | null) => void): Agent;
  };
  export default snmp;
}
