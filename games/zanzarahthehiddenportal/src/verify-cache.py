"""Compare stock Steam 743506 and packaged UI blits without running the game."""
import random, struct, subprocess, sys
from pathlib import Path
from unicorn import Uc, UC_ARCH_X86, UC_MODE_32, UC_HOOK_MEM_WRITE
from unicorn.x86_const import (UC_X86_REG_EBP, UC_X86_REG_ESP, UC_X86_REG_EDX,
                               UC_X86_REG_EAX, UC_X86_REG_EBX, UC_X86_REG_EIP)
original = Path(sys.argv[1]).read_bytes()
root = Path(__file__).resolve().parent.parent/'dist'
patched = subprocess.check_output(['node','-e',
    "process.stdout.write(require('./ui-cache').install(require('fs').readFileSync(process.argv[1])))",
    str(Path(sys.argv[1]).resolve())],cwd=root)
assert patched[0x340:0x346]==b'.zrows'
def emulator(exe):
    cpu=Uc(UC_ARCH_X86,UC_MODE_32)
    cpu.mem_map(0x400000,0x1c00000)
    cpu.mem_write(0x400000,exe[:0x211000])
    cpu.mem_write(0x640000,exe[0x211000:])
    cpu.mem_map(0x3000000,0x500000)
    return cpu
stock, cached = emulator(original), emulator(patched)
bp, src, dst = 0x3480000,0x3000000,0x3200000
def put(cpu,addr,value):
    cpu.mem_write(addr,struct.pack('<I',value))
# Replaying the same pixel must draw from a cached row without rewriting it.
writes=[]
def observe(cpu, access, address, size, value, data):
    writes.append(address)
rng=random.Random(743506)
for bits,mask in [(16,0),(16,0x8000),(24,0),(32,0)]:
    step=bits//8
    for sw,sh,w,h in [(1,1,1,1),(8,6,24,18),(144,65,58,27),(7,4,19,10),
                      (512,4,513,6),(2049,2,2010,2),(8192,1,8192,1),(1,1,8193,1)]:
        pitch, stride = sw*step+12,w*step+16
        pixels=bytearray(rng.randbytes(sh*pitch))
        for i in range(0,len(pixels)-step,2*step):
            pixels[i:i+step]=bytes(step)
        if w==1:
            handle=cached.hook_add(UC_HOOK_MEM_WRITE,observe,begin=0x642000,end=0x642000+0x620000-1)
        for turn in range(3):
            writes.clear()
            if turn==2: pixels[:step]=b'\xff'*step
            bg=rng.randbytes(h*stride+32)
            for cpu in [stock,cached]:
                cpu.mem_write(src,bytes(pixels))
                cpu.mem_write(dst,bg)
                for k,v in {0x38:src,0x34:dst,0x60:w,0x20:w,0x24:sw,0x1c:h,0x2c:sh,0x14:pitch,0x28:stride}.items():
                    put(cpu,bp-k,v)
                put(cpu,0x61acac,1)
                put(cpu,0x61acc4,mask)
                for reg,v in [(UC_X86_REG_EBP,bp),(UC_X86_REG_ESP,bp-256),(UC_X86_REG_EAX,-h),
                              (UC_X86_REG_EBX,w),(UC_X86_REG_EDX,bits)]:
                    cpu.reg_write(reg,v)
                cpu.emu_start(0x5076e6,0x5076fd,count=4000000)
                assert cpu.reg_read(UC_X86_REG_EIP)==0x5076fd
                assert cpu.reg_read(UC_X86_REG_ESP)==bp-256
            assert stock.mem_read(dst,len(bg))==cached.mem_read(dst,len(bg)),(bits,mask,w,h,turn)
            if w==1: assert bool(writes)==(turn!=1), (bits,mask,turn)
        if w==1: cached.hook_del(handle)
print('96 blits matched including row padding and trailing guard bytes')
from unicorn import UC_HOOK_CODE
def stop(cpu, address, size, data):
    cpu.emu_stop()
for cpu in [stock,cached]:
    for at in [0x5075ec,0x507a40]:
        cpu.hook_add(UC_HOOK_CODE,stop,begin=at,end=at)
calls=[]
def count_clip(cpu,address,size,data):
    calls.append(address)
cached.hook_add(UC_HOOK_CODE,count_clip,begin=0x5073b0,end=0x5073b0)
def compare(cpu,rect,viewport,origin,target,source):
    for i,value in enumerate([*viewport,src,*target]):
        put(cpu,0x607570+i*4,value&0xffffffff)
    for i,value in enumerate(rect):
        put(cpu,dst+i*4,value&0xffffffff)
    for i,value in enumerate(source):
        put(cpu,src+12+i*4,value)
    put(cpu,src+28,origin)
    cpu.reg_write(UC_X86_REG_EAX,src)
    cpu.reg_write(UC_X86_REG_EDX,dst)
    cpu.reg_write(UC_X86_REG_ESP,bp)
    cpu.emu_start(0x507530,0x507a41,count=10000)
    pc=cpu.reg_read(UC_X86_REG_EIP)
    assert pc in (0x5075ec,0x507a40),hex(pc)
    return (pc,cpu.reg_read(UC_X86_REG_ESP),
            cpu.mem_read(bp-4-120,64) if pc==0x5075ec else None)
hits=0
for i in range(300):
    rect=(rng.randrange(-80,320),rng.randrange(-60,240),rng.randrange(1,256),rng.randrange(1,256))
    for variant in range(5):
        args=(rect,(5,10,300-variant%2,200),0x00400020+variant//2,(variant,8),(100,70))
        expected=compare(stock,*args)
        assert expected==compare(cached,*args),(args,expected,compare(cached,*args))
        calls.clear()
        assert expected==compare(cached,*args)
        if expected[0]==0x5075ec:
            assert not calls
            hits+=1
print('3000 draw commands matched,',hits,'verified cache hits')

