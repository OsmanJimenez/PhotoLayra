import test from 'node:test';
import assert from 'node:assert/strict';
import {exportSpec,validateEncodedImage,safeExportFilename} from '../src/app/core/export-format.ts';
const png=new Uint8Array([137,80,78,71,13,10,26,10,...Array(24).fill(0)]);
const jpeg=new Uint8Array([255,216,255,...Array(29).fill(0)]);
const webp=new Uint8Array([82,73,70,70,24,0,0,0,87,69,66,80,...Array(20).fill(0)]);
test('export uses explicit MIME, extension, opacity and quality',()=>{
 assert.deepEqual(exportSpec('png',.1),{mime:'image/png',extension:'.png',opaque:false});
 assert.deepEqual(exportSpec('jpeg',.92),{mime:'image/jpeg',extension:'.jpg',quality:.92,opaque:true});
 assert.deepEqual(exportSpec('webp',.8),{mime:'image/webp',extension:'.webp',quality:.8,opaque:false});
 for(const quality of [NaN,Infinity,-1,.19,1.1])assert.throws(()=>exportSpec('webp',quality));
 assert.throws(()=>exportSpec('gif',.92));
});
test('only matching encoding is returned; MIME fallback and mislabeled PNG rejected',async()=>{
 for(const [bytes,mime] of [[png,'image/png'],[jpeg,'image/jpeg'],[webp,'image/webp']] as const){
  const blob=new Blob([bytes],{type:mime}); assert.equal(await validateEncodedImage(blob,mime),blob);
 }
 await assert.rejects(()=>validateEncodedImage(new Blob([png],{type:'image/png'}),'image/webp'));
 await assert.rejects(()=>validateEncodedImage(new Blob([png],{type:'image/webp'}),'image/webp'));
 await assert.rejects(()=>validateEncodedImage(null,'image/webp'));
 await assert.rejects(()=>validateEncodedImage(new Blob([],{type:'image/webp'}),'image/webp'));
});
test('long or unsafe names preserve the requested extension',()=>{
 assert.equal(safeExportFilename('Álbum '+ 'a'.repeat(100)+'.webp').slice(-5),'.webp');
 assert.equal(safeExportFilename('Álbum.webp'),'Album.webp');
 assert.equal(safeExportFilename('../.webp'),'lumaplexa.webp');
 assert.equal(safeExportFilename('a'.repeat(100)+'.lumaplexa.json').length,85);
 assert.equal(safeExportFilename('foto.png'),'foto.png');
});
