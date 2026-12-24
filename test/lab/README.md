# The lab

Farend has to work on networks we have never seen. The lab builds networks out of nothing, inside this computer, and runs
the real scanner on them: real ARP, real broadcasts, real switches' answers. Each one knows what is really there, so the
scan can be marked.

Nothing here can reach a real network. Every network lives in a Linux namespace with no cable to the outside, the lab checks
that before it sends anything, and it all disappears when the program ends. No admin rights needed.

```
node test/lab/run.ts                      every network that is safe to run beside other programs
node test/lab/run.ts brewery vlans        just these
node test/lab/run.ts --list               what there is
node test/lab/run.ts brewery --show       and print what the scan said
node test/lab/run.ts --itself             check the lab instead of the scanner
node test/lab/vm.ts big-office campus     the biggest ones, in a virtual machine
```

The two biggest networks need a kernel of their own. Linux keeps one table of neighbours for the whole computer, so a
thousand pretend ones would crowd out your real connections for a few seconds. `vm.ts` boots a small virtual machine with no
network card for those. It needs KVM, qemu and virtiofsd.

| File | What |
|---|---|
| `networks.ts` | the networks, and what is true about each |
| `brewery.ts` | the sample site turned into a working network, with switches that have learned its cables |
| `wires.ts` | bridges, cables, VLANs and addresses |
| `play.ts`, `things.ts` | plays the devices: web pages, names, switches that answer SNMP |
| `scan.ts` | runs one scan as an ordinary user |
| `check.ts`, `record.ts` | marks it: found everything, made nothing up, right port for every cable, no false alarms |
| `moving.ts` | takes a laptop with a helper on it from network to network |

What every scan is checked for, whatever the network: it stays inside the addresses it was given, never touches industrial
control ports, sends nothing to a printer's raw port, never writes to a switch, and only reads web pages.

## Adding a network

Add an entry to `NETWORKS` in `networks.ts`, then run it with `--itself` first. If the lab is wrong the scan can't be right.
Use the example addresses (`10.20.0.x`) and `macBy('Maker', n)`, never the details of a real network.
