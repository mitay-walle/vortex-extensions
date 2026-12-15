#include <intrin.h>
// Steam 743506 software UI blitter. Entry receives the original frame and depth.
// Store only source bytes, scaled colors and visible runs. Never cache the backdrop.
using U = unsigned;
using B = unsigned char;
struct Row {
    U source, width, original, format;
    U runs;
};
extern "C" int __cdecl draw(int* frame, U bits) {
    if (!bits) {
        // Cache the full clipped draw command for both DirectDraw and its
        // software fallback. Never retain a surface handle or skip a draw.
        // 1024 x 112 bytes in the unused tail of the largest row bank.
        struct Command { __m128i key[3], output[4]; };
        const int* raster = (const int*)frame[-2];
        const int* viewport = (const int*)0x607570;
        __m128i key0 = _mm_setr_epi32(raster[7],(U(viewport[5])<<16) | (viewport[6]&65535),frame[-28],frame[-27]);
        __m128i key1 = _mm_loadu_si128((const __m128i*)(frame-26));
        __m128i key2 = _mm_loadu_si128((const __m128i*)viewport);
        U slot = (U(frame[-26])*2654435769u + U(frame[-25])*2246822519u +
                  U(raster[7])*3266489917u + U(frame[-24])*668265263u) >> 22;
        Command* cmd = ((Command*)0x1ea6000)+slot;
        // Include both offsets of the active target; the first two source
        // coordinates are always zero before the native clip call.
        __m128i diff = _mm_or_si128(_mm_xor_si128(cmd->key[0],key0),
                         _mm_or_si128(_mm_xor_si128(cmd->key[1],key1),_mm_xor_si128(cmd->key[2],key2)));
        if (_mm_movemask_epi8(_mm_cmpeq_epi8(diff,_mm_setzero_si128()))==65535 && frame[-24]>0 &&
            viewport[5]==(short)viewport[5] && viewport[6]==(short)viewport[6]) {
            for(int j=0;j<4;j++) _mm_storeu_si128((__m128i*)(frame-30+j*4),cmd->output[j]);
            return 1;
        }
        int visible;
        __asm {
            mov eax, frame
            lea edx, [eax-104]
            sub eax, 120
            mov ecx, 05073b0h
            call ecx
            mov visible, eax
        }
        if (!visible) return 0;
        frame[-22] = (short)raster[7] + frame[-30];
        frame[-21] = (raster[7] >> 16) + frame[-29];
        frame[-20] = frame[-22] + frame[-28];
        frame[-19] = frame[-21] + frame[-27];
        frame[-18] = viewport[5] + frame[-26];
        frame[-17] = viewport[6] + frame[-25];
        frame[-16] = frame[-18] + frame[-24];
        frame[-15] = frame[-17] + frame[-23];
        if (viewport[5]==(short)viewport[5] && viewport[6]==(short)viewport[6]) {
            cmd->key[0]=key0; cmd->key[1]=key1; cmd->key[2]=key2;
            for(int j=0;j<4;j++) cmd->output[j]=_mm_loadu_si128((const __m128i*)(frame-30+j*4));
        }
        return 1;
    }
    U w = frame[-8], h = frame[-7], sw = frame[-9], sh = frame[-11];
    U step = bits >> 3;
    if ((bits != 16 && bits != 24 && bits != 32) || w != U(frame[-24]) ||
        w-1 >= 8192 || h-1 >= 8192 || sw-1 >= 8192 || sh-1 >= 8192) return 0;
    U mask = 0xffff;
    if (bits == 16 && (*(U*)0x61acac & 1) && *(U*)0x61acc4) mask = *(U*)0x61acc4 & 0xffff;
    U format = mask | (bits << 16);
    B* src = (B*)frame[-14];
    B* dst = (B*)frame[-13];
    U pitch = frame[-5], stride = frame[-10];
    U bytes = ((w-1)*sw/w+1)*step;
    if (pitch < bytes || stride < w*step || pitch > 0x100000 || stride > 0x100000 ||
        (src < dst+stride*h && dst < src+pitch*sh)) return 0;
    // Four disjoint size classes, each holding 524288 pixels. 12 bytes/pixel
    // cover the original, scaled pixels and two 16-bit indices per run.
    U size = w > sw ? w : sw;
    U bank = size <= 128 ? 0 : size <= 512 ? 1 : size <= 2048 ? 2 : 3;
    U capacity = 128 << (2*bank);
    U shift = 20 + 2*bank;
    U delta = 0;
    for (U y=0; y<h; ++y) {
        U slot = (((U)src ^ (w*65537)) * 2654435769u) >> shift;
        Row* row = (Row*)(0x642000 + bank*0x620000 + slot*(capacity*12+sizeof(Row)));
        B* saved = (B*)(row+1);
        B* scaled = saved+capacity*4;
        unsigned short* spans = (unsigned short*)(scaled+capacity*4);
        U i = 0;
        if (row->source == (U)src && row->width == w && row->original == sw && row->format == format) {
            for (; i+16<=bytes; i+=16) {
                __m128i a = _mm_loadu_si128((const __m128i*)(saved+i));
                __m128i b = _mm_loadu_si128((const __m128i*)(src+i));
                if (_mm_movemask_epi8(_mm_cmpeq_epi8(a,b)) != 0xffff) break;
            }
            for (; i+4<=bytes && *(U*)(saved+i)==*(U*)(src+i); i+=4) {}
            while (i<bytes && saved[i]==src[i]) ++i;
        }
        if (i != bytes) {
            row->source = (U)src;
            row->width = w;
            row->original = sw;
            row->format = format;
            row->runs = 0;
            __movsb(saved,src,bytes);
            U error = 0, offset = 0;
            bool open = false;
            for (U x=0; x<w; ++x) {
                B* p = saved+offset;
                bool visible = step==4 ? p[3]!=0 : step==3 ? (p[0]|p[1]|p[2])!=0 : (*(unsigned short*)p & mask)!=0;
                if (visible) {
                    if (!open) {
                        spans[row->runs++] = (unsigned short)(x*step);
                        spans[row->runs++] = 0;
                    }
                    spans[row->runs-1] += (unsigned short)step;
                    B* q = scaled+x*step;
                    *(unsigned short*)q = *(unsigned short*)p;
                    if (step>=3) q[2]=p[2];
                    if (step==4) q[3]=p[3];
                }
                open = visible;
                error += sw;
                while (error>=w) { error-=w; offset+=step; }
            }
        }
        for (U k=0; k<row->runs; k+=2) {
            U start = spans[k];
            __movsb(dst+start,scaled+start,spans[k+1]);
        }
        dst += stride;
        delta += sh;
        while (delta>=h) { delta-=h; src+=pitch; }
    }
    return 1;
}
