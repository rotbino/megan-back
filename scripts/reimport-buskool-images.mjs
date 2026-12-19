// scripts/reimport-buskool-images.ts
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  writeFileSync
} from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { MongoClient } from "mongodb";

// src/importer/pascal-template.ts
var PASCAL_TEMPLATE = {
  w: 111,
  h: 39,
  a: "AAAAAAAAAAgICAgIBgQCBgYGBgYGBgYGBgYGBgYGBj0yADMUHBgXExYUAAAREQYVHyIZCwUMFA8XGx0eGCAjDAkCAAECBw4OCAcFCQsJCQ8TEQkNDhESDg8JDRIRDw4YFxgQDw4OBwYAAAAIDAEAAAAAAAAAAAcHBAQECw4SDw8PDw8PDw8PDw8PDw8PD2MAAAAZIRoYFBgTDxESEw0QAgoMAwMDAw8NDAsJCQYGFBAFBggLFBINDRIRDA0OExEQJS0rHQ0PIh4WDhAUFx0nGhkbGRMQHQUAAAEEBAAAAAAAAAAAAAYICgwMCggGBgYGBgYGBgYGBgYGBgYGBkU9ADIUHRcUGRkaGCEbEAQNDhMTCgoZICojISI1MzMuFBEVEw8MDg4LCwsHDQwHCxASFBUVFBEQFRARDxMVFxokICIaFzkeFAYAAAAAAAAAAAAAAAAAAAsLBwQAAAAABwcHBwcHBwcHBwcHBwcHB0Q9AAYaIBkZEhgYFBcUEwsDAgQFCAUGHgYEBgUCCAMQERQUExoXFBERERENEBESFR4jFxIRHS40CxwsOzcpGBwuIyQmGhcPEwYGAwMEAAIACAAADiIBAgMBAwwJAAMNCwYDCBUABAAAAAAAAAAAFQkAAAALACswRioRAAAKHx0ZIR0NAQwoNB8CAAAGMDoAFgYAAAACAAUFBQcGBgcHBQgGBQIHAwQEBgEDBQQCAAQZEx4eBQAKHjEGEwczAAAABgQADBECDykVDAUAAQsHBQUGBQ4YGgUFBQUFBwoLCgAHERkkBAccIA8ACiEqMQAAAQMFBwQCIEYOAQIpNSYOAAIBAAMDAAEAAQICAQICAA8SFhcLAwIBBQIAAAAAAhANBwQKCw0BTBIVEAszAAAAAgEBCAECATVvgICXl5CAgICAgICAgICAgICAgICAgIZ7dXeZgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAf4CAgICAgICAgICAgICAgICAgICAgICAgICAgICAKhAoFQokAAQGBQkFBBgRUYCZgIaAgIGAjI2VgICAgImAi4uNjIuLlJORjo6AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICYgICAgFMSFhEXBSIFCAYEBAw4gICQgImYgJmAiISLgICAjJKPkI6Pj5CRjo+SlZaAgICAgICAgICAgICAgICAgICAgICAgICLgICAgICAgICAgICAgICAgICAiYmJgICAgICAgICAgICAk5mRgICAgJCZgIBCAwICIAAACgQCAQGAgJSTgI+IgHOAk4yFh4CAjJGNi4iHh4iJjouFgoKAgICAgICAgICAgICAgICOgICAlYCAgICAgICQgICAgICAgICAgICAgICAiYCJiYCAgICAgICAgICAgICAgJmAgICAgIBiLAoACwkADwQCAAGAl4CAgJCNjplwgICNhY6Ah46LiYeHhoeIiICRkpCRgJmAgICAgICAgICAgICRgICRgI+FlJmAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAmYCAgICAGAgAABMJEQcKBQCAiYiYgIBymZmZVYCAg4+Rg4qKiomJiouMkoCIgoKOgICAgICAgICAgICAgICAgICANJmZmYCAgI6AgICAgICAgICAgICAgICAgICAiICAgICAgICAgICAgICAmZmZgICAgICAAD8ABQwNBBEIIACAgICWio2Ii5WMiICAh5mKgICIf5aFgZWJi4B8mXqTgICAgICAgICAgICAgICAgICAmZmZRICHgICAgICAgICAgICAgICAgICAg4CAkJSOgICAjYmAgICAgICXWpmZgICUmYCACRcABQAABA8IIACAiI6XiY6HkpmZgICKbIWJk5mZipCRgICAkpB9lHOYgICAgICAgICAgICAgICXgICAY5mZhICAgI+AgICAgICAgICTgICAfX1mgICAiYSNk4CAgICAgICAgICAQYqWgICAgICAAgNjDgAJBA0GGQCOio+UgIxyY5mXhZmZjZWKkYKWgn+ZhomDfZKCjHKZgICAgICAgICAgICAgICPgICAY5mZeoCAgICAgICAgICAgIB9doB5e4iBloCAgICTjYCAmY+AgICAgICAPZmZgICRgICABARjDz4XBgUPDBCMgI2AkIuJlJmZgZGZY2NjhoCZmYCAmXZjhYWIk32Zh4uBh4CAmYB0hWOZhoBgjICAY5mZdoCAgIOZd4RqgICAgIeZdnSTY3uAgICAkoCFjJmZmZmZmJWAl4CAmZmZgICAgICAPAABHAYDBgUPCg+KgIyAj4qGkJmZk5iZmZmZY2OAmY2AY46ZgYOKlo2AdJmZbYCAgHNjmZmZmZmZmYCZmZmZeJmAgJmZmZeAgICAgF6YZFhvcnyEgICZmY5ajZmNmZmZmZmPgICAmZmZgICAgICAMQkMGiQKBQUOCQ+KgIuOjomKipljmVhjWmOZmZlUgJeAi5mZe4yHkY6AeJmZeoCTgIWZmWx4bXWCgICAmZmZhpmAkJmZY4CZgICZanBgWGp7ZW5sg5SAmY2VmWOTgICZlZljaYCAmZmZgICAgICAOQkIAhoDBAUOCA+KgIqOjYqZY5djgICZkoljmZljmZmXjpmZa5GDi46VZpmZdYCPk5mZmYWAmZmAmYCAmZmZgICUmZmZgJmXgICZmYiAW3GMbHtjiYCZgWOZY4CZmZmAmGOZmYCAmZmZgICAgICALyAVGgkMAwUNCA6LgICPgImZY5aDmICOjYB3mZmRgY2WjpmZbZB9ipCAfpmZj4CZgGOZmWeAgICAjoCAmZmZeJSZmW2YgICAgJiZjYCAgICAmXdjeXWAa2OZWpmAgICAgJaZmYCAmZmZgICAgICALBIhIQoLAggNDQ2OgICNgJZjY5l7gIB9gIBqjJmZXZOAlpmRj4KZfHeAeJmZjoCWmXpjmZmFiICAgICAmZmZY5mZmZiZgICZgJmZgICAioCAl4BxhoCZd4uZkoqAmYaUmX2ZmYCAmZmZgICAgICALBYuDhUZAQcLDA2OgICNgJNjY5mMgICZgJOAiJmZlYCAmZljc4CQi42ZY5mZmY6AmYCZepmZVX6ZgICAmZmZfGOZmZSAgICZgJmZgICAgICZgIB7eoCAjpmZgICHgICAgIiZmYCAmZmZgICAgICAGAgaKxccAwgMDQ6QgICQgJVjipmEgICRgJmZmZmTmZCAmZmRho57gIWAmZmZmZOAk4CAgGOZmWOAgICAmZmZgJljmZSAgICAgJmZmYCAgICAgICMe5l/a5mZgJmAgJaAgImZmZeAmZmZgICAgICAPRU5DRgKBAgJDgyRgJOAjJZji49jmICAmZmVl5mOgIeAmYpjjpaPmX50mZmZjYCAgJaAgIBymWNjloiAmZmZmYBpmZljgICRgJWZl4CSgICRmX18dISAk5mZfZmAgYCAmZOZmYCAmZmZgICAgICAIw0ZDgMDBQcKDAyQgICAgI9jmZmZmYCZmUlGlZljgICZmZmZY29ylImVmZmZTJOAmICVgICBmZmZgICWmZmZgICZmZmZU4CZgISNkZeAgICAgJSAY4WJmWOZY4CZmZmZeZmZY4CAmZmZgICAgICAKQwRFxkqBggKDQuRgICQiYxjlJljY36ZkZmZmZaMhIqAY5WZY2NjY5iZmZmZmIBpVIpscUFUmZljkoCAmZmZjJaAZX2ZY12ZlICZmZmMgICAZn9ri4CIgFOZmWOZgICIY5ljgpeAY5ljgICAgICATCsTCQMABQcKDAyPgJmPgICZmZmEjpmYY2OVY5mQhoCAmWOZmY6ZmWNAmZmZZ5mAY5mZmZmZmXWZmYB8mZmZgICAgJiZmW9qgICAmZmZmZCRjZmNmZmTmYB4lJmZi2OVmZmBgJGCY32AgICAgICAOCAUEgQLBQYKDAuPgJmQgIBjSVyFgH+ZmZljl5mAjZmGmUtjY2NjY4mZY5leboCAXpmZmZliRWaAmYB4Y2JrgICAlZhlho2YgICAmZmZmZmSkZmZgJeAgICAdGOZmZmWY42AlYCAmZmZgICAgICANycaEBMCBgUjACaFgJSUgJOAgICJgImKgImQj4CLi4ySjoyAgJmZgIeZgICAgICAkICAgICAgICAgICAgICAmYCAmYCAgICAgICSgICAgICAgICAjYCAgICKgJmFeYJ7k4qPk4CAgICAmICAjICALCgtHAoLBggUACSJgICAgICFhpWAgJKVj4CQgICAgICZgICWlI+Mi4CWgJmAgICAgICAgICAgICAgICAmYCAgICAgICAlYCAgICAgICAgICAgICAgICAgICAj42YgICRgJGAgICAgICAgICAgICAOB8UGgkLCAkJADSMgICAmZmOgJWPjICAgICAgI2AjI+AjICOgIeKhYiAgJGAgICAgICAgICAgICAgICAgICAgICAgICAgICAgJGAgICAgICAgICAgICAgICAgICAgICXmYuAipCSgICAgJKAgICAJRgMFCApBAgDDhJYgICAgICAh4OQj46NjYyLi42OjY2NjY2Oi4CIiYmAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgJSZl4CAgICAmYA6HRYQCgEKBAIFOg1OXYCAmZmYmZWUgICAgICAgICAgICAgICAgJiAmY2AgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAlo9/gICAgICAiY+Uk4CAloCAgEcaGBkDBQkCAAANCAYHFk1pgICAgICAj46OjY2MjI6Ojo6Ojo6OjYyKiouAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICAgICPhoCAgICALBwnGAUHCgYQAAZQBSwHbA8VIjZzbw0ACwsLCwwMDAwMDAwMDAwMDBEIERciKCoNBQEBGiIiJSIuGBYQEgkTHhsXExMYGRwfCRYdJh4lJS42Nj1GNzgxGiomEAUABRAUDg8PDRcUDAwUIwEUQB0kYxM8DAYJCgARAwYEAAcDBAYICwsLCggGCgoKCgoKCgoKCgoKCgoKCQMAAAALCAAVCwwIBwoFBAIaGxoYGBgYGBYXFx4hGhcYAwYDAgoLGBkvGBcVGAwJEh8YGiAiKR4kJCMfGhsXHBcaRD0NDQUMBgAAAhEMAAIAAwICAAcKChEKAQcHBQEBBAQEBAQEBAQEBAQEBAQEBAMHCQgPCBkGEAoBBhISCgIYGRgZKCscFxoaFyEeFhoGAAQDAAoLChM0GiEeGBEcEAwFGiITFxQWFhITDAoKCwsJFB0qBR4+BgsKARwfAAICAgMDAgIDDgADAQEBAQQDAwAAAAAAAAAAAAAAAAAAAy8ABgkLAjMbBwEAAgEAAwoZGhoYGBwXGRoaGRkZGxsJAwUEBg0GBxAbEhoSHRohDAEMHRgFCxYaDAwKCQgEBgYZCBEJFwEUCgAFACEgAAAdBAoKBAgEBxMMAwAAAQkQAAAAAAAAAAAAAAAAAAAAAAAAAQMEKSATCwIbAwACBAgXCxoOGhQXCzwsGgoZEiAlGQICGBQDAxsyEBkrEwlCDRkMAAcLBQ0gBgYGAAAGAgQVDQ0AFAMOGhkMBhsRAwBF",
  // آلفا 0..1 (÷255)
  cB: "////////Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/P83tP+lIe1+NZF9k//97jek/Pz8/Pz8/Pz8/Pz8/Pz8/9/fk/7Y/Pz8/Pz8/Pz8/P/e7ez9NibvbW3v399e2iVtfVnKEe01f0nv///c/Pz//////////P/f39/f39/f39/f39/f39/f39/f39/f39/c/Pz+tsn+Eln9fVkh2pPef4D8/tve7P/f39/f39/f39/f3pOD39/f39/f39/f3939EPz8/P0iNPz8/Pz8/Pz+kjZaylj+b91L//z8/P/f/////////Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/P9v3P/dyjUQ/Pz8/Pz8/VkhkPz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz9ttsSfsrJ2dnut4I2bu9fp0smt9/eycnuy4PebX2iNVj8/91L/////////Pz8/Pz8/P/f39/c/Pz8/9/f39/f39/f39/f39/f39833P/eysoSbbY274MnEu/f3143p9/c/Pz/g9/dbP/etibvX7dfE17vJ0s2thJ/AwD8/Pz8/Pz8/Pz8/Pz8/P2iWf4mflkhb5HZNPz8/P/f/u/c/u7Y/uz8/9+DpPz+Sydf3zcD3Pz8/Pz8/Pz8/wPc/Pz8/P1JWSEhNPz8/Pz8/Pz8/Pz8/P1b3Pz8/W2g/Pz8/P/f39/f39/f39+T39/f39/d/9/f3Tff39/f3Pz8/P2hytj9IP38/aD9/P/f/u8A/trY/tnJSPz8/P4k/Pz8/P5KfpE0/Pz8/aH+EPz8/lo1o9z8/Pz8/pH9/fz/39/f39/f3klZo9z8/Pz8/P/f3Pz8/P/c/9/f39z/39z8/Pz8/SPf3Pz8/P/c/P3+N9/ek9/f3P40/Vj9/Pz//9/f3yT8/P/fy///39/f///////////////////////f39/fS////////////////////////////////////////////////9///////////////////////////////////////9/c/Pz+EPz8/9z/39z/39//3//f///f/9/f3//////f/9/f39/f39/f39/f////////////////////////////////////////////////////////////////////////////////////3//////fAPz9fPz/39z/39z/3///3//f3//f/9/f3////9/f39/f39/f39/f39/f////////////////////////////////3////////////////////////9/f3////////////////9/f3//////f3///X9/c/Pz8/9z/39z////f3//f3//f/9/f39///9/f39/f39/f39/f39/f////////////////////3////9//////////3////////////////////9//39/////////////////////f////////3aPc/P/c/9z/3P/f/9/////f39/f3///39/f/9/f39/f39/f39//39/f3/+3////////////////3///3//f39/f/////////////////////////////////////////////////////9///////SPc/P/c/9z+SPz//9/f3//+SPz8/9///9/f39/f39/f39/f39//39/f3////////////////////////RD8/e/////f/////////////////////////9///////////////////bT8/////////Pz8/9/c/94Q/jT/////39/eyPz8/5P//9/f3///39/f39/f39//39/f3////////////////////////Pz8/rf/3////////////////////////9///9/f3////9/f////////3Xz8////39///P20/9z8/94k/kj//9/f39/eyPz8////39/f39/f39/f3////9/f39/f3///////////////////3////Nz8/if////f////////////b////xLvk////9/f39///////////////cj8/////////9/c39z/395I/n/f39/f3//fANz8/9/f39/f39/f39/f39/f39/f39/f3///////////////////3////Nz8/n//////////////////E4P/AiYSt4P/////39///pLL/////////ZD8////3////9z839z/3RPc/9z/3//f/9/ekPz8/dj8/Nzc3tv/39///f203qff39/f3rWRkW///9/+Jezc/P1Zb9///Nz8/rf///6lkP03N/////5uEiZaEN6n/////9//3m00/Pz8/W5//9///Pz8/////////Pz/3Pz/3P/c/9z/3//f/9/efPz8/Pz9IPz8/Nzf/9/f/Nz8/hPf39/L/hD8/P////5Y3Pz8/Pz8/0v/3Pz8/wPf//1s/P4T//////82NcmiNpLbg///k9+CtPz8/Pz8/Pz+W////Pz8/////////P/f3cj9NP/c/9z/3//f39/eWPz83f22WZDc/Pz+E//f/Pz8/kvf39/f/ez8/Vv/3/0g/P1KJqY1f////Pz8/1/f/aD8/N//3//+2e7bSjWSWu5KS6ff/95s/Pzep//+kVj83wP//Pz8/////////Uvf3Pz/3P/c/9z/3//f39/eJNz83///39803Pz83yff3Pz8/tvf39/f3fz8/X//3yT8/P7v/9/f/9///Pz8///97Pz9S//f3//+NVp//4Ja76Yk3m//39zc/N//39/f/qTc/X///Pz8/////////Ul9IP0TAP/c/9z/3///3//d/Nz9t9//39/+fPz8/u/f3Pz8/tvf39/f/Xz8/dv/3/zc/P5//////9///Pz8/14Q/P1vN/////7Ztcv//////98k3aNf/4Dc/wPf//////4Q/P///Pz8/////////SFtkcmSWP/c/9z/3///3//c3Nz9y///3///bPz8/qff/Pz8/u/f39/f/TT8/f//394Q3Pz+ExP//////Pz8/rT8/P7v3///3/3ty////9///9//Arf/tlj8/5Pf/9/f397Y/P///Pz8/////////SHZWsnY/P/c/9z/3///3//c3Nz97///3//f/Pz8/qf//Pz830v/39/f3Nz8/f/f/9/+bWz8/aM33////Pz8/uzc/P5/////3/21f///////g///ywP//lj8////3/////7Y/P///Pz8/////////cvd2qYlNcvc/9z/3///3//c3Pz929//3//fNP0g/xPf/Pz8/xPf3//f/Pz8/iff/9////zc/Pzf/////Pz8//4Q3P2T//////3tfxP/////////SdqT3rT8///f///f//7I/P7v/Pz8/////////Pz8/raS7P/c/9z/3//f/9/c3Pz839///9+B/Pz8///f/Pz83n/fp9/etPz8/jf////f///9WPzc39/f/Pz8/9/+kPz83///3/5ttm//3///39+2fZLv/xD8/xPf39///940/P///Pz8/////////REhEtvf3P/c/9z/3//////c3Pz8/tv/39/dISD83///gPz8/N+3397tfPz8/6ff/zf/3//9/Pz8////EPz8///+7SD8/qf/3/6lyZMD//////7J2N8337Tc/N//39/f30kQ/N///Pz8/////////X7tkrT8/W/c/9z/3///39/c3Pz83N3Kbe0g/Pz/k9/f/Nz8/Nzc3Nz8/Pz8/n//kUnbN0ttSPz839///Pz8/9/f/uz8/N9L39/+WaIS2////wIR2n//3/38/PzfE///ENz83svf/Nz83////////P0g/9z8/P/c/9z/3/+D3//8/P0SSPz8/Nzc/N4T39///ezc/Pz8/PzekPz8/2/f/Nz8/Pz8/P1ab9/+WPz8//////20/P2jt////kl9odn9yX3Kf1/f39/+JRD8/Pzc/Pz+k//fNNz9E////////SGRf0vf3P/c/9z/3/+T3//83P2jS/3s/Pz83xPf/9/f34J83Nzc3N7bgNz9oyf//cj8/Pz9Nbdv/9/+kN2hI////97JkW2SN////xIltZGhte6Tg//f/////nzc/Pz8/N6T/9///X1Zt////////X20/Xz/3P/eWP5L3//f3//f////3//f3//f39//39/f39/f//9vg//f3////////9///////////////////9///9//////////3/////9f/////9//////3/9etn5vN2/f39///////8v//9///TT8/mz/SP/d7P5L3///////39/f///f39//3///////k///39/f39//3//f/////////////////////9///////////9///////////////////////////9/f3///3//f/////////////////Vl8/n5byaPc/P5/3////9+T3//f39/////////f/9/f/9//3//fy9/f///f///////////////////////////////////////f////////////////////////////35Pf/9/f3//////f/////X41tfz8/9/c/P9vk////////9/f39/f39/f39/f39/f39/f39//39/f///////////////////////////////////////////////////////////////////////////////fk9///////9//3ZD8/aPf39/c/qffN9///9/f39/f3/////////////////////+n/6ff/////////////////////////////////////////////////////////////////6fL3////////9/L39///9/////fSPz9/Pz/3Pz+f9/f39/f3////////9/f39/f39/f39/f39/f39/f39/f////////////////////////////////////////////////////////////////////////////////39///////97s/Pz/3Pz8/Pz+79633pHbk99fExPf3Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz9EREQ/Tff3RE1kX0RNTVJbW2hWW1Zof42EhHJNaFJISEhISE1IREhNSEhNckhSPz8/dm0/Pz8/P397P0Q/P/eWPz9bNz8/Pz/3Pz8/9z8/P/f3Pz8/Pz8/Pz8/9/f39/f39/f39/f39/f39z8/Pz/3jff3X6n3ZD+p9/d2f3ZkZGRock1IRD8/P1Jb9/f39192ZF8/UlZWf41Nlp+frcDb28Sy19fX4ODk7ffg9/fSP/f39/c/Pz8/P/c/9z8///f39/f3Pz8/Pz/3Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz/39z8/P01SPz8/P/dkaFs/Pz8/X3ZoPz8/SG33P/f3Pz+Jez8/dkg/n40/hPeyPz8/ltfkwLafZFtIPz/t9z8/9z8/9/f39z8/P/c/P/f3Pz/39z/39/f3Pz8/9///////////////////9/c/Pz/39z8/9/c/9/f39/dydn97Vj9Ne4mEf3+EiY33P/f3Pz/39z8/7W1IzZ8/wPc/Pz8/0vf39/fNrY0/Pz/39z8/9/c/9z/3Pz8/P/c/P/f3Pz8/9z8/P///9z8/9///////////////////9z8/Pz/3Pz/39z8/P//39/c/com7dj8/aD8/P01bPz8/P/f3Pz/39z8/1z8/zVs/Vj8/P/f39z8/Pz9o//8/Pz8/P/c/P/f3Pz8/Pz8/9z8/",
  // رنگ جوهر — کانال آبی 0..255
  cG: "////////JiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJsHlJuAwZ0l7TklO//9ne+AmJiYmJiYmJiYmJiYmJiYm7+/b/6gmJiYmJiYmJiYmJu+tZyY1dq3QRGfv78uodkRJP11xZzVJxmf//+8mJib/////////Ju/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+8mJiaeo2xxhWxJPzBilO+P1SYmqO+tJu/v7+/v7+/v7+/vlNXv7+/v7+/v7+/v72wrJiYmJjB7JiYmJiYmJiaUe4WjhSaK7zr//yYmJu//////////JiYmJiYmJiYmJiYmJiYmJiYmJiYmJiYmJtDvJu9deysmJiYmJiYmPzBOJiYmJiYmJiYmJiYmJiYmJiYmJiZYqLePo6NiYmee1XuKrcvgxrye7++jXWej1e+KSVN7PyYm7zr/////////JiYmJiYmJu/v7+8mJiYm7+/v7+/v7+/v7+/v7+/v78HvJu+jo3GKWHut1by3re/vy3vg7+8mJibV7+9EJu+edq3L5cu3y628xsGecY+ysiYmJiYmJiYmJiYmJiYmJlOFbHaPhTBE22I1JiYmJu//re8mragmrSYm79XgJiaAvMvvwbLvJiYmJiYmJiYmsu8mJiYmJjo/MDA1JiYmJiYmJiYmJiYmJj/vJiYmRFMmJiYmJu/v7+/v7+/v79vv7+/v7+9s7+/vNe/v7+/vJiYmJlNdqCYwJmwmUyZsJu//rbImqKgmqF06JiYmJnYmJiYmJoCPlDUmJiYmU2xxJiYmhXtT7yYmJiYmlGxsbCbv7+/v7+/vgD9T7yYmJiYmJu/vJiYmJu8m7+/v7ybv7yYmJiYmMO/vJiYmJu8mJmx77++U7+/vJnsmPyZsJib/7+/vvCYmJu/q/Pzv7+/8/Pz8/Pz8/Pz8/Pz8/Pz8/O/v7+/G/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz87/z8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz87+8mJiZxJiYm7ybv7ybv7/zv/O/8/O/87+/v/Pz8/O/87+/v7+/v7+/v7+/8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pzv/Pz8/O+yJiZJJibv7ybv7ybv/Pzv/O/v/O/87+/v/Pz87+/v7+/v7+/v7+/v7+/8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pzv/Pz8/Pz8/Pz8/Pz8/Pz8/Pz87+/v/Pz8/Pz8/Pz8/Pz87+/v/Pz8/O/v/PzL7+8mJiYm7ybv7yb8/O/v/O/v/O/87+/v7/z87+/v7+/v7+/v7+/v7+/8/Pz8/Pz8/Pz8/Pz8/Pzv/Pz87/z8/Pz8/Pzv/Pz8/Pz8/Pz8/Pz8/Pz87/zv7/z8/Pz8/Pz8/Pz8/Pz8/O/8/Pz8/PzvU+8mJu8m7ybvJu/87/z8/O/v7+/v/Pzv7+/87+/v7+/v7+/v7/zv7+/v/OX8/Pz8/Pz8/Pz8/Pzv/Pzv/O/v7+/8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz87/z8/Pz8MO8mJu8m7yaAJib87+/v/PyAJiYm7/z87+/v7+/v7+/v7+/v7/zv7+/v/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8KyYmZ/z8/O/8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz87/z8/Pz8/Pz8/Pz8/Pz8WCYm/Pz8/Pz8JiYm7+8m73Emeyb8/Pzv7++jJiYm2/z87+/v/Pzv7+/v7+/v7/zv7+/v/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8JiYmnvzv/Pz8/Pz8/Pz8/Pz8/Pz8/Pz87/z87+/v/Pz87+/8/Pz8/PzvSSYm/Pzv7/z8Jlgm7yYm73YmgCb87+/v7++jJiYm/Pzv7+/v7+/v7+/v/Pz87+/v7+/v/Pz8/Pz8/Pz8/Pz8/Pzv/Pz8HSYmdvz8/O/8/Pz8/Pz8/PzQ/Pz8t63b/Pz87+/v7/z8/Pz8/Pz8/Pz8XSYm/Pz8/Pz87+8d7ybv74Amj+/v7+/v/O+yHSYm7+/v7+/v7+/v7+/v7+/v7+/v7+/v/Pz8/Pz8/Pz8/Pz8/Pzv/Pz8HSYmj/z8/Pz8/Pz8/Pz8/Py31fyydnGe1fz8/Pzv7/z8lKP8/Pz8/Pz8TiYm/Pzv/Pz87yYd7ybvK+8m7ybv/O/87++UJiYmYiYmHR0dqPzv7/z8bFgdme/v7+/vnk5ORPz87/x2Zx0mJj9E7/z8HSYmnvz8/JlOJjXB/Pz8/IpxdoVxHZn8/Pz87/zvijUmJiYmRI/87/z8JiYm/Pz8/Pz8JibvJibvJu8m7ybv/O/87++PJiYmJiYwJiYmHR387+/8HSYmce/v7+r8cSYmJvz8/IUdJiYmJiYmxvzvJiYmsu/8/EQmJnH8/Pz8/MF7XVN7lKjV/Pzb79WeJiYmJiYmJiaF/Pz8JiYm/Pz8/Pz8Ju/vXSY1Ju8m7ybv/O/v7++FJiYdbFiFTh0mJiZx/O/8JiYmgO/v7+/8ZyYmP/zv/DAmJjp2mXtJ/Pz8JiYmy+/8UyYmHfzv/PyoZ6jGe06FrYCA4O/874omJh2Z/PyUPyYdsvz8JiYm/Pz8/Pz8Ou/vJibvJu8m7ybv/O/v7+92HSYd/Pzv78EdJiYdvO/vJiYmqO/v7+/vbCYmSfzvvCYmJq387+/87/z8JiYm/PxnJiY6/O/v/Px7P4/81YWt4HYdivzv7x0mHfzv7+/8mR0mSfz8JiYm/Pz8/Pz8OkkwJiuyJu8m7ybv/Pzv/O9sHSZY7/zv7/yPJiYmre/vJiYmqO/v7+/8SSYmYvzv/B0mJo/8/Pz87/z8JiYmy3EmJkTB/Pz8/KhYXfz8/Pz877wdU8v81R0msu/8/Pz8/HEmJvz8JiYm/Pz8/Pz8MEROXU6FJu8m7ybv/Pzv/O8dHSZd/Pzv/PzQJiYmme/8JiYmre/v7+/8NSYmbPzv73EdJiZxt/z8/Pz8JiYmniYmJq3v/Pzv/Gdd/Pz87/z87/yynvzlhSYm2+/87+/v76gmJvz8JiYm/Pz8/Pz8MGI/o2ImJu8m7ybv/Pzv/O8dHSZn/Pzv/O/8JiYmmfz8JiYdxvzv7+/vHSYmbO/87/yKRCYmU8Hv/Pz8JiYmrR0mJo/8/Pzv/FhJ/Pz8/PzV/Pzqsvz8hSYm/Pzv/Pz8/KgmJvz8JiYm/Pz8/Pz8Xe9imXY1Xe8m7ybv/Pzv/O8dJiZi7/zv/O/BJjAmt+/8JiYmt+/v/O/8JiYmdu/87/z8/B0mJh38/Pz8JiYm/HEdJk78/Pz8/GdJt/z8/Pz8/PzGYpTvniYm/O/8/O/8/KMmJq38JiYm/Pz8/Pz8JiYmnpStJu8m7ybv/O/87+8dJiYd7/z879VsJiYm/O/8JiYdj+/g7++eJiYme/z8/O/8/Pw/Jh0d7+/8JiYm7/yUJiYd/Pzv/IpYivzv/Pzv7+WPTq38tyYmt+/v7/z873smJvz8JiYm/Pz8/Pz8KzArqO/vJu8m7ybv/Pz8/O8dJiYmqPzv7+8wMCYd/PzVJiYmHeXv761JJiYm4O/8wfzv/PxsJiYm/Py3JiYm/PytMCYmmfzv/JldTrL8/Pz8/KNiHcHv5R0mHfzv7+/vxismHfz8JiYm/Pz8/Pz8Sa1OniYmRO8m7ybv/Pzv7+8dJiYdHV2KZzAmJibb7+/8HSYmHR0dHSYmJiYmj/zbOmLBxtA6JiYd7/z8JiYm7+/8rSYmHcbv7/yFU3Go/Pz8snFij/zv/GwmJh23/Py3HSYdo+/8HSYd/Pz8/Pz8JjAm7yYmJu8m7ybv/NXv/PwmJiuAJiYmHR0mHXHv7/z8Zx0mJiYmJh2UJiYm0O/8HSYmJiYmJj+K7/yFJiYm/Pz8/FgmJlPl/Pz8gElTYmxdSV2Py+/v7/x2KyYmJh0mJiaU/O/BHSYr/Pz8/Pz8ME5Jxu/vJu8m7ybv/Nvv/PwdJlPG/GcmJiYdt+/87+/v1Y8dHR0dHajVHSZTvPz8XSYmJiY1WND87/yUHVMw/Pz876NORE57/Pz8t3ZYTlNYZ5TV/O/8/Pz8jx0mJiYmHZT87/z8ST9Y/Pz8/Pz8SVgmSSbvJu+FJoDv/O/v/O/8/Pzv/O/v/O/v7/zv7+/v7+/8/NDV/O/v/Pz8/Pz87/z8/Pz8/Pz8/Pz8/Pz87/z87/z8/Pz8/Pzv/Pz8/Mv8/Pz87/z8/Pzv/Muej4rB0O/v7/z8/Pz86vz87/z8NSYmiibGJu9nJoDv/Pz8/Pzv7+/8/O/v7/zv/Pz8/Pzb/Pzv7+/v7/zv/O/8/Pz8/Pz8/Pz8/Pz8/Pz87/z8/Pz8/Pz87/z8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz87+/v/Pzv/O/8/Pz8/Pz8/Pz8/Pz8P0kmj4XqU+8mJo/v/Pz879vv/O/v7/z8/Pz8/O/87+/87/zv/O/q7+/8/O/8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/O/8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pzv2+/87+/v/Pz8/O/8/Pz8SXtYbCYm7+8mJtDb/Pz8/Pz87+/v7+/v7+/v7+/v7+/v7+/v7/zv7+/8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/O/b7/z8/Pz87/zvTiYmU+/v7+8mme/B7/z87+/v7+/v/Pz8/Pz8/Pz8/Pz8/Pz8/OD84O/8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz84Orv/Pz8/Pz87+rv7/z87/z8/O/GJiZsJibvJiaP7+/v7+/v/Pz8/Pz87+/v7+/v7+/v7+/v7+/v7+/v7+/8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pz8/Pzv7/z8/Pz8760mJibvJiYmJiat757vlGLb78u3t+/vJiYmJiYmJiYmJiYmJiYmJiYmJiYrKysmNe/vKzVOSSs1NTpERFM/RD9TbHtxcV01UzowMDAwMDUwKzA1MDA1XTA6JiYmYlgmJiYmJmxnJismJu+FJiZEHSYmJibvJiYm7yYmJu/vJiYmJiYmJiYm7+/v7+/v7+/v7+/v7+/v7yYmJibve+/vSZnvTiaZ7+9ibGJOTk5TXTUwKyYmJjpE7+/v70liTkkmOj8/bHs1hY+PnrLQ0Lejy8vL1dXb5e/V7+/GJu/v7+8mJiYmJu8m7yYm/+/v7+/vJiYmJibvJiYmJiYmJiYmJiYmJiYmJiYmJibv7yYmJjU6JiYmJu9OU0QmJiYmSWJTJiYmMFjvJu/vJiZ2ZyYmYjAmj3smce+jJiYmhcvbsqiPTkQwJibl7yYm7yYm7+/v7yYmJu8mJu/vJibv7ybv7+/vJiYm7///////////////////7+8mJibv7yYm7+8m7+/v7+9dYmxnPyY1Z3ZxbGxxdnvvJu/vJibv7yYm5VgwwY8msu8mJiYmxu/v7+/BnnsmJibv7yYm7+8m7ybvJiYmJu8mJu/vJiYm7yYmJv//7yYm7///////////////////7yYmJibvJibv7yYmJv/v7+8mXXatYiYmUyYmJjVEJiYmJu/vJibv7yYmyyYmwUQmPyYmJu/v7yYmJiZT//8mJiYmJu8mJu/vJiYmJiYm7yYm",
  // سبز
  cR: "////////JCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJMHlJOAuZkd6TEdM//9meuAkJCQkJCQkJCQkJCQkJCQk7+/b/6gkJCQkJCQkJCQkJO+tZiQzda3QQmbv78uodUJHPVxwZjNHxmb//+8kJCT/////////JO/v7+/v7+/v7+/v7+/v7+/v7+/v7+/v7+8kJCSeo2twhGtHPS5hlO+O1iQkqO+tJO/v7+/v7+/v7+/vlNbv7+/v7+/v7+/v72spJCQkJC56JCQkJCQkJCSUeoSjhCSJ7zj//yQkJO//////////JCQkJCQkJCQkJCQkJCQkJCQkJCQkJCQkJNDvJO9ceikkJCQkJCQkPS5MJCQkJCQkJCQkJCQkJCQkJCQkJCRXqLeOo6NhYWae1nqJrcvgxrye7++jXGaj1u+JR1J6PSQk7zj/////////JCQkJCQkJO/v7+8kJCQk7+/v7+/v7+/v7+/v7+/v78HvJO+jo3CJV3qt1ry3re/vy3rg7+8kJCTW7+9CJO+eda3L5cu3y628xsGecI6ysiQkJCQkJCQkJCQkJCQkJFKEa3WOhC5C22EzJCQkJO//re8kragkrSQk79bgJCR/vMvvwbLvJCQkJCQkJCQksu8kJCQkJDg9Li4zJCQkJCQkJCQkJCQkJD3vJCQkQlIkJCQkJO/v7+/v7+/v79vv7+/v7+9r7+/vM+/v7+/vJCQkJFJcqCQuJGskUiRrJO//rbIkqKgkqFw4JCQkJHUkJCQkJH+OlDMkJCQkUmtwJCQkhHpS7yQkJCQklGtrayTv7+/v7+/vfz1S7yQkJCQkJO/vJCQkJO8k7+/v7yTv7yQkJCQkLu/vJCQkJO8kJGt67++U7+/vJHokPSRrJCT/7+/vvCQkJO/q/f3v7+/9/f39/f39/f39/f39/f39/e/v7+/G/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f397/39/f39/f39/f39/f39/f39/f39/f39/f39/f397+8kJCRwJCQk7yTv7yTv7/3v/e/9/e/97+/v/f39/e/97+/v7+/v7+/v7+/9/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f3v/f39/e+yJCRHJCTv7yTv7yTv/f3v/e/v/e/97+/v/f397+/v7+/v7+/v7+/v7+/9/f39/f39/f39/f39/f39/f39/f39/f3v/f39/f39/f39/f39/f39/f397+/v/f39/f39/f39/f397+/v/f39/e/v/f3L7+8kJCQk7yTv7yT9/e/v/e/v/e/97+/v7/397+/v7+/v7+/v7+/v7+/9/f39/f39/f39/f39/f3v/f397/39/f39/f3v/f39/f39/f39/f39/f397/3v7/39/f39/f39/f39/f39/e/9/f39/f3vUu8kJO8k7yTvJO/97/39/e/v7+/v/f3v7+/97+/v7+/v7+/v7/3v7+/v/eX9/f39/f39/f39/f3v/f3v/e/v7+/9/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f397/39/f39Lu8kJO8k7yR/JCT97+/v/f1/JCQk7/397+/v7+/v7+/v7+/v7/3v7+/v/f39/f39/f39/f39/f39/f39KSQkZv39/e/9/f39/f39/f39/f39/f39/f397/39/f39/f39/f39/f39VyQk/f39/f39JCQk7+8k73AkeiT9/f3v7++jJCQk2/397+/v/f3v7+/v7+/v7/3v7+/v/f39/f39/f39/f39/f39/f39JCQknv3v/f39/f39/f39/f39/f39/f397/397+/v/f397+/9/f39/f3vRyQk/f3v7/39JFck7yQk73UkfyT97+/v7++jJCQk/f3v7+/v7+/v7+/v/f397+/v7+/v/f39/f39/f39/f39/f3v/f39GyQkdf39/e/9/f39/f39/f3Q/f39t63b/f397+/v7/39/f39/f39/f39XCQk/f39/f397+8b7yTv738kju/v7+/v/e+yGyQk7+/v7+/v7+/v7+/v7+/v7+/v7+/v/f39/f39/f39/f39/f3v/f39GyQkjv39/f39/f39/f39/f231v2ydXCe1v39/f3v7/39lKP9/f39/f39TCQk/f3v/f397yQb7yTvKe8k7yTv/e/97++UJCQkYSQkGxsbqP3v7/39a1cbme/v7+/vnkxMQv397/11ZhskJD1C7/39GyQknv39/ZlMJDPB/f39/YlwdYRwG5n9/f397/3viTMkJCQkQo797/39JCQk/f39/f39JCTvJCTvJO8k7yTv/e/97++OJCQkJCQuJCQkGxv97+/9GyQkcO/v7+r9cCQkJP39/YQbJCQkJCQkxv3vJCQksu/9/UIkJHD9/f39/cF6XFJ6lKjW/f3b79aeJCQkJCQkJCSE/f39JCQk/f39/f39JO/vXCQzJO8k7yTv/e/v7++EJCQba1eETBskJCRw/e/9JCQkf+/v7+/9ZiQkPf3v/S4kJDh1mXpH/f39JCQky+/9UiQkG/3v/f2oZqjGekyErX9/4O/974kkJBuZ/f2UPSQbsv39JCQk/f39/f39OO/vJCTvJO8k7yTv/e/v7+91GyQb/f3v78EbJCQbvO/vJCQkqO/v7+/vayQkR/3vvCQkJK397+/97/39JCQk/f1mJCQ4/e/v/f16PY791oSt4HUbif3v7xskG/3v7+/9mRskR/39JCQk/f39/f39OEcuJCmyJO8k7yTv/f3v/e9rGyRX7/3v7/2OJCQkre/vJCQkqO/v7+/9RyQkYf3v/RskJI79/f397/39JCQky3AkJELB/f39/ahXXP39/f3977wbUsv91hsksu/9/f39/XAkJP39JCQk/f39/f39LkJMXEyEJO8k7yTv/f3v/e8bGyRc/f3v/f3QJCQkme/9JCQkre/v7+/9MyQka/3v73AbJCRwt/39/f39JCQkniQkJK3v/f3v/WZc/f397/397/2ynv3lhCQk2+/97+/v76gkJP39JCQk/f39/f39LmE9o2EkJO8k7yTv/f3v/e8bGyRm/f3v/e/9JCQkmf39JCQbxv3v7+/vGyQka+/97/2JQiQkUsHv/f39JCQkrRskJI79/f3v/VdH/f39/f3W/f3qsv39hCQk/f3v/f39/agkJP39JCQk/f39/f39XO9hmXUzXO8k7yTv/f3v/e8bJCRh7/3v/e/BJC4kt+/9JCQkt+/v/e/9JCQkde/97/39/RskJBv9/f39JCQk/XAbJEz9/f39/WZHt/39/f39/f3GYZTvniQk/e/9/e/9/aMkJK39JCQk/f39/f39JCQknpStJO8k7yTv/e/97+8bJCQb7/3979ZrJCQk/e/9JCQbju/g7++eJCQkev39/e/9/f09JBsb7+/9JCQk7/2UJCQb/f3v/YlXif3v/f3v7+WOTK39tyQkt+/v7/3973okJP39JCQk/f39/f39KS4pqO/vJO8k7yTv/f39/e8bJCQkqP3v7+8uLiQb/f3WJCQkG+Xv761HJCQk4O/9wf3v/f1rJCQk/f23JCQk/f2tLiQkmf3v/ZlcTLL9/f39/aNhG8Hv5RskG/3v7+/vxikkG/39JCQk/f39/f39R61MniQkQu8k7yTv/f3v7+8bJCQbG1yJZi4kJCTb7+/9GyQkGxsbGyQkJCQkjv3bOGHBxtA4JCQb7/39JCQk7+/9rSQkG8bv7/2EUnCo/f39snBhjv3v/WskJBu3/f23GyQbo+/9GyQb/f39/f39JC4k7yQkJO8k7yTv/dbv/f0kJCl/JCQkGxskG3Dv7/39ZhskJCQkJBuUJCQk0O/9GyQkJCQkJD2J7/2EJCQk/f39/VckJFLl/f39f0dSYWtcR1yOy+/v7/11KSQkJBskJCSU/e/BGyQp/f39/f39LkxHxu/vJO8k7yTv/dvv/f0bJFLG/WYkJCQbt+/97+/v1o4bGxsbG6jWGyRSvP39XCQkJCQzV9D97/2UG1Iu/f3976NMQkx6/f39t3VXTFJXZpTW/e/9/f39jhskJCQkG5T97/39Rz1X/f39/f39R1ckRyTvJO+EJH/v/e/v/e/9/f3v/e/v/e/v7/3v7+/v7+/9/dDW/e/v/f39/f397/39/f39/f39/f39/f397/397/39/f39/f3v/f39/cv9/f397/39/f3v/cuejonB0O/v7/39/f396v397/39MyQkiSTGJO9mJH/v/f39/f3v7+/9/e/v7/3v/f39/f3b/f3v7+/v7/3v/e/9/f39/f39/f39/f39/f397/39/f39/f397/39/f39/f39/f39/f39/f39/f397+/v/f3v/e/9/f39/f39/f39/f39PUckjoTqUu8kJI7v/f3979vv/e/v7/39/f39/e/97+/97/3v/e/q7+/9/e/9/f39/f39/f39/f39/f39/f39/f39/f39/f39/e/9/f39/f39/f39/f39/f39/f39/f3v2+/97+/v/f39/e/9/f39R3pXayQk7+8kJNDb/f39/f397+/v7+/v7+/v7+/v7+/v7+/v7/3v7+/9/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/e/b7/39/f397/3vTCQkUu/v7+8kme/B7/397+/v7+/v/f39/f39/f39/f39/f39/eD94O/9/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f394Orv/f39/f397+rv7/397/39/e/GJCRrJCTvJCSO7+/v7+/v/f39/f397+/v7+/v7+/v7+/v7+/v7+/v7+/9/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f39/f3v7/39/f39760kJCTvJCQkJCSt757vlGHb78u3t+/vJCQkJCQkJCQkJCQkJCQkJCQkJCQpKSkkM+/vKTNMRykzMzhCQlI9Qj1Sa3pwcFwzUjguLi4uLjMuKS4zLi4zXC44JCQkYVckJCQkJGtmJCkkJO+EJCRCGyQkJCTvJCQk7yQkJO/vJCQkJCQkJCQk7+/v7+/v7+/v7+/v7+/v7yQkJCTveu/vR5nvTCSZ7+9ha2FMTExSXDMuKSQkJDhC7+/v70dhTEckOD09a3ozhI6OnrLQ0Lejy8vL1tbb5e/W7+/GJO/v7+8kJCQkJO8k7yQk/+/v7+/vJCQkJCTvJCQkJCQkJCQkJCQkJCQkJCQkJCTv7yQkJDM4JCQkJO9MUkIkJCQkR2FSJCQkLlfvJO/vJCR1ZiQkYS4kjnokcO+jJCQkhMvbsqiOTEIuJCTl7yQk7yQk7+/v7yQkJO8kJO/vJCTv7yTv7+/vJCQk7///////////////////7+8kJCTv7yQk7+8k7+/v7+9cYWtmPSQzZnVwa2twdXrvJO/vJCTv7yQk5VcuwY4ksu8kJCQkxu/v7+/BnnokJCTv7yQk7+8k7yTvJCQkJO8kJO/vJCQk7yQkJP//7yQk7///////////////////7yQkJCTvJCTv7yQkJP/v7+8kXHWtYSQkUiQkJDNCJCQkJO/vJCTv7yQkyyQkwUIkPSQkJO/v7yQkJCRS//8kJCQkJO8kJO/vJCQkJCQk7yQk",
  // قرمز
  d: "gICAgICAgHt7e3t7fH1+fHx8fHx8fHx8fHx8fHx8fJmfgJ53fHiAe3l6gIB+gIN1cG5zen15dXh0cnFxdHBuiIaBgIB/fHh5e3x9e3p7e4qFfnt6f4WJe36FiYiEf3t5d3t/fnp7g3+AgIB8en+AgICAgICAgISEgoKCh4mMioqKioqKioqKioqKioqKisOAgICFh31+gX16enh9goiBgXp6gIKBfoqJiIeGhoSDjYqDgISHjYyJiYyLiImJjX54bWlqcXqAb3F1eHd2dHGFgIGGgXaBk32AgH99fYCAgICAgICAgHx7enl5ent8fHx8fHx8fHx8fHx8fHx8fKKpgKJ8gHV1c3Nyc29yen58eHZ2e3pzb2pub25lZmZpdnd1dnh9g4SBgoJ+fn6BhoCBhoqMiIaDjoqEfX2FjJGDdniAeGNwjX2AgICAgICAgICAgICAgIeHhIKAgICAhYWFhYWFhYWFhYWFhYWFhZypgISGh36CfICHioiHhYeCgICChYN9cH2ChIN/e4KDf4aJi4yIiYWGh4eCf4KGhnBudHd3cWhmenFqYmRrc3mCfX+EgXZ7in99fn5+gIGAgoB/hIl/gH5/gYaFgH6AhIKBg4aAfYCAgICAgICAhoaAgIB6gG9vYW15gIB7cHFzb3F5f3lsZXSBgIB8cHKAdHyAgICBgIODg4SEg4SEg4WEg4F/goKCfYCBg4OBgH5zdnh6gYB7cXt8e3x7gICAgYF/g4R/hHh3en1/f398fX19fYCCg319fX19fn9/eoB8gYB3gnxxb3iAgX18e4CAgIGDhIOBgWd8gH5rZW15gIGAf35+gICAgIGBgH+BgHh2dHR6foGAfX6AgICAf36AhIKBh4mAWYB1enp7gICAgYCAg39/f6TJ4ODn5+Lg4ODg4ODg4ODg4ODg4ODg4NvU0NHE4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg1+Dg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODgnItrdXp+gH58g3uDgnOLt+Dp4Nvg4Njg4ODm4ODg4N7g39/g4N/f5eTj4eHg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODo4ODg4LiGdHd5fW+DhX2Cgnqm4ODi4N7o4Ong3drf4ODg4OTi4uHi4uLj4eLk5ubg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODf4ODg4ODg4ODg4ODg4ODg4ODg3d7e4ODg4ODg4ODg4ODg5Ojj4ODg4OLp4OCfgoF+cICAh36BgX/g4OXk4OHd4M/g5ODb3ODg4OPh393c3N3e4d/b2dng4ODg4ODg4ODg4ODg4ODh4ODg5uDg4ODg4ODj4ODg4ODg4ODg4ODg4ODg3uDd3uDg4ODg4ODg4ODg4ODg4Ong4ODg4ODCdYaAeoWAin2BgIDg5+Dg4OPg4enM4ODg2+Hg3OHf3tzc3Nzd3eDj5OLj4N/g4ODg4ODg4ODg4ODj4ODj4OLb5eng4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg6eDg4ODgdYWAgI17i3yAfYDg3t3o4OCDMzMzuuDg2uLj2t7e3t7e3t/f5ODd2dnh4ODg4ODg4ODg4ODg4ODg4ODgZzMzbuDg4OHg4ODg4ODg4ODg4ODg4ODg4ODg3eDg4ODg4ODg4ODg4ODgYDMz4ODg4ODggGCAg4h5g398gIDg4ODn3uCgOjU5zeDg3One4ODd1+bb2Obd3+DV6dPk4ODg4ODg4ODg4ODg4ODg4ODgMzMzjuDc4ODg4ODg4ODg4ODg4ODg4ODg2uDg4uXh4ODg4d3g4ODg4ODnZTMz4ODl6eDge3uAg4CAgn97gYDg3eHn3uGgNzMz4ODeydve5enp3uLj4ODg4+PW5c7o4ODg4ODg4ODg4ODg4ODn4ODgSTMzfODg4OHg4ODg4ODg4ODK4ODgrKW54ODg3drg5ODg4ODg4ODg4ODgdDs14ODg4ODggYFJiYCFgoB8g4Dh3uLl4OClSTM02+np4Obf49nn2Nbp3N7a1uTZ4M7p4ODg4ODg4ODg4ODg4ODi4ODgSTMzj+Dg4ODg4ODg4ODg4OCsv+CofHib0ODg4ODl4ODgl6Lg4ODg4ODgcDMz4ODj4ODggn5JimCPfYN4iHjf4OHg4t+UNjMzbTczSUlJpODp6eDgc2hJmNvd5NbpnFteVODg6eB9cEkzPVNg4ODgSTMzmeDg4JdXREqs4ODg4Ix3fYd3SZbg4ODg5ODbjUEzMzMzTpLg5+DgMzMz4ODg4ODgYoCAcXyBfYN4hnje4ODg4t6QODMzNjM8MzMzSUng6eHgSTgzeNne5tzgeTMzSeDg4IdJMzMzMzMzxODpMzMzp+ng4E4zM3fg4ODg4KeAbmuAkaHH4ODW6cyTOTM5MzMzMzOJ4ODgMzMz4ODg4ODgZ4WIe257fYN4hXje4N/h4d6IOzNJc26GaEkzMzN74OfgOjMzhODc4+HgcjMzVeDl4EUzM1Z9k4Ba4ODgMzMzwOngXjMzSeDp4OCpc56rgGSHnoODzuXg6Y01M0ma4OCXSzNJouDgMzMz4ODg4ODgaoWFf3OBfoN4hXje4N/h4N58STRJ4ODp5LlJMzNJu+nnOTMznOPZ3+HmdzMzXeDiuTMzM6jg6eng6eDgMzMz4OBvMzNF4Onn4OCASpDgsYeqwHxJjODp2EkzSeDp6engm0kzU+DgMzMz4ODg4ODgbnZ2c3uEfoN5hXjf4ODi4N5zSTRl6ODh4OCOMzM3puHnOTMznePV3uPgWzMza+Dp4EkzM4zg4ODg4eDgMzMzuXczM1y/4ODg4KlgZ+Dg4ODg6a5JY7jguUkzneng4ODg4HczM+DgMzMz4ODg4ODgbHp3en2Af4V5iHnh4ODh4OZJSTNq4ODV4OC1OjMzkOXgNTM3q9np1dHgTjMzdODm6XlJMzN4sODg4ODgMzMzlTMzM63p4ODp4G5l4ODg3uDg5+ClnODfhzoz097g6dzl6aEzM+DgMzMz4ODg4ODgbHxvg3xzf4R6iHnh4ODg4ORJSTNw4ODp4OXgPDMzm+DgMzNJs+Dj3+DpSTMzc+Hg6eCOWDMzbLXp4ODgMzMzpUkzM5Lg4ODp4GBT4ODg4ODS4ODRqODgiTMz4ODc4ODg4KQzM+DgMzMz4ODg4ODge4V8h390f4V6iHni4ODi4OZJOzNt1+Dj4OnAMzw2t+LgMzM3sOHU4NvgMzMzfOXg5ODg4EkzM0ng4ODgMzMz4HdJM1ng4ODg4G5Tt+Dg4ODg4OC+bpfXljMz4Ojg4Ofg4KEzM63gMzMz4ODg4ODgYXVjgoODfYV7iXrj4OTg4OZJOjhJ6ODg6dJzNDM44NzgMztJkebV6daYMzMzgODg4Ofg4OBYM0lJ5t3gMzMz6eCQMzNJ4ODj4I1gjuDk4ODj6c6PYafgtTMzrenX2ODg6YAzM+DgMzMz4ODg4ODgb3p0g4KCfYR7iHni4ODg4OFJMzMzqeDp6bFgPjNJ4ODSMzMzScXO5alUMzMzreTgv+Dm4OB1MzMz4OC2MzMz4OCuPDMzj+Dp4JhnWrLg4ODg4KNtSbfd30kzSeDp6enptjgzSeDgMzMz4ODg4ODgdIN7hHNrfoV7iXrj4ODi3uBJNjNJSWqObzwzMzTP2t/gSTUzSUlJSTQzMzMzkuC7X2ytsqBfMzNJ5ODgMzMz4OfgnkEzSanp5eCJXHem4ODgoXlwkeDd4HkzM0m34OCwSTNJn+fgSTNJ4ODg4ODgWW12hn5/fYR7iHri4NLi4OAzMziEOTMzSUk1SXfi2+DgbkkzMzkzM0mJMzMztOngSTMzMzMzM1eO6eCHMzMz4ODg4GEzM2bC4ODghVNcanNmVmWRyenk6eB9OjMzOkk1MzOT4OO2SUFE4ODg4ODgZ3d6h4KHfYR7iHri4Nbj4OBJW2q74HEzMzNJtung4Onc0olJSUlJSaXSSTNqquDgbzMzMzNXcbPg6eCSSWlQ4ODg5qRlVFuA4ODgt3xgV1xib5fS4Ofg4ODgjkkzMzM1SZXg5uDgU0pg4ODg4ODgcHhze3aBfIOCgIHb4OXl4OXg4ODd4N3e4N7i4uDf39/k4eDg4M3S4Nzp4ODg4ODg4uDg4ODg4ODg4ODg4ODg6eDg6eDg4ODg4ODk4ODg4L3g4ODg4eDg4ODe4Mmcjoyzyt7i5eDg4ODg4+Dg4ODgbWtpgnqEfYV9gIHd4ODg4ODb3Obg4OTm4eDi4ODg4ODW4ODm5eLf3+Dm4Ojg4ODg4ODg4ODg4ODg4ODg6eDg4ODg4ODg5uDg4ODg4ODg4ODg4ODg4ODg4ODg4eDo4ODj4OPg4ODg4ODg4ODg4ODgbHZ2g4CHfoZ7gIbg4ODg6dbh4Obi4ODg4ODg4OHg3+Lg4ODh4Nza293g4OPg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4OPg4ODg4ODg4ODg4ODg4ODg4ODg4ODn1t/g3+Lk4ODg4OTg4ODgdYB9fnBrgoV+eYmx4ODg4ODg3Nrj4uHh4ODf3+Hh4OHg4eHh3+Dd3t3g4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4OXW5+Dg4ODg6eCneHR3fYCHgoF9ioigwODg6eno6ebl4ODg4ODg4ODg4ODg4ODg4Nrg2+Hg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg2d7W4ODg4ODg3t3l5eDg5uDg4LCLdHN/fXuBgH+BhYOEjrXI4ODg4ODg4uHh4ODg3+Hh4eHh4eHh4ODe3t/g4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODg4ODi2+Dg4ODgnohsdH2Eenx4gHyYg4mEkH2Ml5mpqImAenp6enp6enp6eXl5eXl6end8d3RwbWx5foCAc3J2dXBtdnd6en15dnZ6foB+fntzfXdzb3Jvb21oZmVjZ2dse21xeH2Af3x1eHh4eX59eXp1boCBX3F0SXZien2Fe4B3gnx9gISCfXx7enp6ent8h4eHh4eHh4eHh4eHh4eHhn6Af4CHgICOfIKFfnuAgoF8fXx5eXl6e3Z2dXBvcnd4goSCgXx+eXhodnh4fYB8gYOChYqRlIqIkZCPjo6MkZCOrqmGeYOHg4CAfnd5gIGAgn5+gISHh4uHf3x8fX+AfX19fX19fX19fX19fX19fX58e3uKhXN8d3x/fXZ3eoF5enhza2pxeXx6dG9wdnqDgIKBgHt/fnZlfHFwgoByf4iBc292gYmMh4SCfHx7enqFjXFqg3BhhIeGgHFwgIF+foKCfn6CiYCCgICAf35+goCAgICAgICAgICAgICAgqCAfHuHgWZyhICAgYCAgYZ7fH19d3F2fX9+fX1+f4CGfoOCfHmEhHdyinp4jINvhIB5cXN9hY+SiIiEgYB9fXyRhXd7j4B1hoCDgG9vgIBxfYeHfXt9hHZ5foCAgHt4gICAgICAgICAgICAgICAgH+Af36Ca3CMh35yfoCBgoV0fn+EfHZ0fWJpc3t4d29tc4GBc3WCgnJnh3NqiH1ee3N5gISHg3lwfHx+gIB9f311eYiAdoKJc3N5fHJ3goBd"
  // نقشهٔ تشخیص (−0.65..0.65)
};

// src/importer/pascal-wm-core.ts
var DOG_SIGMA = 7;
var SCALES = [0.55, 0.62, 0.7, 0.78, 0.85, 0.92, 1, 1.08, 1.15, 1.25, 1.35, 1.5, 1.65];
var MIN_SCORE = 0.45;
var MIN_EVIDENCE = 5;
var ALPHA_FLOOR = 0.12;
var INK_THRESHOLD = 0.03;
var DENOISE_SIGMA = 1.3;
var DENOISE_ABOVE = 0.25;
var COARSE_DIV = 2;
var FINE_RANGE = 8;
var SUB_DS = [-0.012, -6e-3, 0, 6e-3, 0.012];
var SUB_DXY = [-0.5, -0.25, 0, 0.25, 0.5];
var AG_GAP = 0.35;
var AG_DAMP = 0.85;
var AG_MAX = 2;
var BG_SIGMA = 9;
var BG_KSIZE = 55;
var INK_PIX = 0.05;
var cachedMaps = null;
function b64ToU8(b64) {
  return new Uint8Array(Buffer.from(b64, "base64"));
}
function loadMaps() {
  if (cachedMaps) return cachedMaps;
  const { w, h } = PASCAL_TEMPLATE;
  const n = w * h;
  const a = new Float32Array(n);
  const c = new Float32Array(n * 3);
  const d = new Float32Array(n);
  const qa = b64ToU8(PASCAL_TEMPLATE.a);
  const qB = b64ToU8(PASCAL_TEMPLATE.cB);
  const qG = b64ToU8(PASCAL_TEMPLATE.cG);
  const qR = b64ToU8(PASCAL_TEMPLATE.cR);
  const qd = b64ToU8(PASCAL_TEMPLATE.d);
  for (let i = 0; i < n; i++) {
    a[i] = qa[i] / 255;
    c[i * 3] = qR[i];
    c[i * 3 + 1] = qG[i];
    c[i * 3 + 2] = qB[i];
    d[i] = (qd[i] / 127.5 - 1) * 0.65;
  }
  cachedMaps = { a, c, d, w, h };
  return cachedMaps;
}
function areaResize(src, sw, sh, dw, dh) {
  if (sw === dw && sh === dh) return src;
  const out = new Float32Array(dw * dh);
  const rx = sw / dw;
  const ry = sh / dh;
  for (let y = 0; y < dh; y++) {
    const y0 = y * ry;
    const y1 = Math.min(sh, y0 + ry);
    const iy0 = Math.floor(y0);
    const iy1 = Math.min(sh, Math.ceil(y1));
    for (let x = 0; x < dw; x++) {
      const x0 = x * rx;
      const x1 = Math.min(sw, x0 + rx);
      const ix0 = Math.floor(x0);
      const ix1 = Math.min(sw, Math.ceil(x1));
      let sum = 0;
      let cnt = 0;
      for (let sy = iy0; sy < iy1; sy++) {
        const wy = Math.min(y1, sy + 1) - Math.max(y0, sy);
        const row = sy * sw;
        for (let sx = ix0; sx < ix1; sx++) {
          const wx = Math.min(x1, sx + 1) - Math.max(x0, sx);
          sum += src[row + sx] * wy * wx;
          cnt += wy * wx;
        }
      }
      out[y * dw + x] = cnt > 0 ? sum / cnt : 0;
    }
  }
  return out;
}
function blurMap2D(src, w, h, sigma) {
  const radius = Math.max(1, Math.ceil(sigma * 3));
  const ksize = radius * 2 + 1;
  const k = new Float32Array(ksize);
  let ksum = 0;
  for (let i = 0; i < ksize; i++) {
    const t = (i - radius) / sigma;
    k[i] = Math.exp(-0.5 * t * t);
    ksum += k[i];
  }
  for (let i = 0; i < ksize; i++) k[i] /= ksum;
  const tmp = new Float32Array(src.length);
  const out = new Float32Array(src.length);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = 0; i < ksize; i++) {
        const xx = Math.min(w - 1, Math.max(0, x + i - radius));
        s += k[i] * src[row + xx];
      }
      tmp[row + x] = s;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let s = 0;
      for (let i = 0; i < ksize; i++) {
        const yy = Math.min(h - 1, Math.max(0, y + i - radius));
        s += k[i] * tmp[yy * w + x];
      }
      out[y * w + x] = s;
    }
  }
  return out;
}
function gaussKernel(ksize, sigma) {
  const radius = (ksize - 1) / 2;
  const k = new Float32Array(ksize);
  let s = 0;
  for (let i = 0; i < ksize; i++) {
    const t = (i - radius) / sigma;
    k[i] = Math.exp(-0.5 * t * t);
    s += k[i];
  }
  for (let i = 0; i < ksize; i++) k[i] /= s;
  return k;
}
function sampleMap2D(base, bw, bh, s, ox, oy) {
  const th_ = base.length / PASCAL_TEMPLATE.w | 0;
  const tw_ = PASCAL_TEMPLATE.w;
  let src = base;
  if (s < 0.995) {
    const sig = 0.55 * (1 / s - 1);
    if (sig > 0.05) src = blurMap2D(base, tw_, th_, sig);
  }
  const out = new Float32Array(bw * bh);
  const u0 = new Int32Array(bw);
  const u1 = new Int32Array(bw);
  const fu = new Float32Array(bw);
  const v0 = new Int32Array(bh);
  const v1 = new Int32Array(bh);
  const fv = new Float32Array(bh);
  for (let i = 0; i < bw; i++) {
    const u = (i - ox) / s;
    const a0 = Math.floor(u);
    u0[i] = Math.min(tw_ - 1, Math.max(0, a0));
    u1[i] = Math.min(tw_ - 1, Math.max(0, a0 + 1));
    fu[i] = Math.min(1, Math.max(0, u - a0));
  }
  for (let j = 0; j < bh; j++) {
    const v = (j - oy) / s;
    const b0 = Math.floor(v);
    v0[j] = Math.min(th_ - 1, Math.max(0, b0));
    v1[j] = Math.min(th_ - 1, Math.max(0, b0 + 1));
    fv[j] = Math.min(1, Math.max(0, v - b0));
  }
  for (let j = 0; j < bh; j++) {
    const r0 = v0[j] * tw_;
    const r1 = v1[j] * tw_;
    const w1 = fv[j];
    const w0 = 1 - w1;
    for (let i = 0; i < bw; i++) {
      const fx = fu[i];
      const gx = 1 - fx;
      const top = src[r0 + u0[i]] * gx + src[r0 + u1[i]] * fx;
      const bot = src[r1 + u0[i]] * gx + src[r1 + u1[i]] * fx;
      out[j * bw + i] = top * w0 + bot * w1;
    }
  }
  return out;
}
async function dogResponse(gray, w, h, sigma) {
  const sharp = (await import("sharp")).default;
  const u8 = new Uint8Array(w * h);
  for (let i = 0; i < u8.length; i++) u8[i] = Math.max(0, Math.min(255, Math.round(gray[i])));
  const { data, info } = await sharp(Buffer.from(u8), { raw: { width: w, height: h, channels: 1 } }).blur(sigma).raw().toBuffer({ resolveWithObject: true });
  const stride = info.channels === 1 ? 1 : info.channels;
  const out = new Float32Array(w * h);
  for (let i = 0; i < out.length; i++) out[i] = gray[i] - data[i * stride];
  return out;
}
function pearson(T, P, n) {
  let tm = 0;
  let pm = 0;
  for (let i = 0; i < n; i++) {
    tm += T[i];
    pm += P[i];
  }
  tm /= n;
  pm /= n;
  let num = 0;
  let tv = 0;
  let pv = 0;
  for (let i = 0; i < n; i++) {
    const t = T[i] - tm;
    const p = P[i] - pm;
    num += t * p;
    tv += t * t;
    pv += p * p;
  }
  const den = Math.sqrt(tv * pv);
  return den < 1e-9 ? -1 : num / den;
}
function bestNCC(R, rw, rh, T, tw, th, flatGuard) {
  const n = tw * th;
  let tMean = 0;
  for (let i = 0; i < n; i++) tMean += T[i];
  tMean /= n;
  let tVar = 0;
  for (let i = 0; i < n; i++) {
    const t = T[i] - tMean;
    tVar += t * t;
  }
  if (tVar < 1e-12) return null;
  const W = rw + 1;
  const ii = new Float64Array(W * (rh + 1));
  const ii2 = new Float64Array(W * (rh + 1));
  const iab = new Float64Array(W * (rh + 1));
  for (let y = 0; y < rh; y++) {
    let rowSum = 0;
    let rowSum2 = 0;
    let rowAbs = 0;
    for (let x = 0; x < rw; x++) {
      const v = R[y * rw + x];
      rowSum += v;
      rowSum2 += v * v;
      rowAbs += Math.abs(v);
      ii[(y + 1) * W + (x + 1)] = ii[y * W + (x + 1)] + rowSum;
      ii2[(y + 1) * W + (x + 1)] = ii2[y * W + (x + 1)] + rowSum2;
      iab[(y + 1) * W + (x + 1)] = iab[y * W + (x + 1)] + rowAbs;
    }
  }
  const win = (tbl, x0, y0, x1, y1) => tbl[y1 * W + x1] - tbl[y0 * W + x1] - tbl[y1 * W + x0] + tbl[y0 * W + x0];
  let bestScore = -2;
  let bestX = 0;
  let bestY = 0;
  const pw = rw - tw + 1;
  const ph = rh - th + 1;
  if (pw <= 0 || ph <= 0) return null;
  for (let py = 0; py < ph; py++) {
    for (let px = 0; px < pw; px++) {
      const x1 = px + tw;
      const y1 = py + th;
      const meanAbs = win(iab, px, py, x1, y1) / n;
      if (meanAbs < flatGuard) continue;
      const s = win(ii, px, py, x1, y1);
      const s2 = win(ii2, px, py, x1, y1);
      const pVar = s2 - s * s / n;
      if (pVar < 1e-9) continue;
      let num = 0;
      for (let y = 0; y < th; y++) {
        const ro = (py + y) * rw + px;
        const to = y * tw;
        for (let x = 0; x < tw; x++) num += T[to + x] * R[ro + x];
      }
      num -= tMean * s;
      const score = num / Math.sqrt(tVar * pVar);
      if (score > bestScore) {
        bestScore = score;
        bestX = px;
        bestY = py;
      }
    }
  }
  return bestScore > -2 ? { score: bestScore, x: bestX, y: bestY } : null;
}
function evidenceOf(R, rw, x, y, w, h) {
  let s = 0;
  for (let j = 0; j < h; j++) {
    const ro = (y + j) * rw + x;
    for (let i = 0; i < w; i++) {
      const v = R[ro + i];
      if (v > 0) s += v;
    }
  }
  return s / (w * h);
}
function stdOf(m, n) {
  let m0 = 0;
  for (let i = 0; i < n; i++) m0 += m[i];
  m0 /= n;
  let v = 0;
  for (let i = 0; i < n; i++) {
    const t = m[i] - m0;
    v += t * t;
  }
  return Math.sqrt(v / n);
}
async function detectWatermark(gray, w, h) {
  const maps = loadMaps();
  const TW = maps.w;
  const TH = maps.h;
  const cw = Math.max(1, Math.floor(w / COARSE_DIV));
  const ch = Math.max(1, Math.floor(h / COARSE_DIV));
  const cgray = areaResize(gray, w, h, cw, ch);
  const cR = await dogResponse(cgray, cw, ch, DOG_SIGMA / COARSE_DIV);
  let best = { score: -2, scale: 0, x: 0, y: 0, w: 0, h: 0 };
  for (const s of SCALES) {
    const tw = Math.round(TW * s);
    const th = Math.round(TH * s);
    if (tw < 40 || w < tw + 2 || h < th + 2) continue;
    const ctw = Math.round(tw / COARSE_DIV);
    const cth = Math.round(th / COARSE_DIV);
    if (ctw < 6 || cth < 4 || cw < ctw + 2 || ch < cth + 2) continue;
    const T = areaResize(maps.d, TW, TH, ctw, cth);
    if (stdOf(T, T.length) < 3e-3) continue;
    const hit = bestNCC(cR, cw, ch, T, ctw, cth, 0.5);
    if (hit && hit.score > best.score) {
      best = {
        score: hit.score,
        scale: s,
        x: hit.x * COARSE_DIV,
        y: hit.y * COARSE_DIV,
        w: tw,
        h: th
      };
    }
  }
  if (best.scale === 0) return null;
  const R = await dogResponse(gray, w, h, DOG_SIGMA);
  const idx = SCALES.indexOf(best.scale);
  const bases = [SCALES[idx - 1], best.scale, SCALES[idx + 1]].filter((v) => v != null);
  let fine = null;
  for (const base of bases) {
    for (let ds = -0.04; ds <= 0.04; ds += 0.02) {
      const s = base + ds;
      const tw = Math.round(TW * s);
      const th = Math.round(TH * s);
      if (tw < 40 || w < tw + 2 || h < th + 2) continue;
      const T = areaResize(maps.d, TW, TH, tw, th);
      if (stdOf(T, T.length) < 3e-3) continue;
      for (let dy = -FINE_RANGE; dy <= FINE_RANGE; dy++) {
        for (let dx = -FINE_RANGE; dx <= FINE_RANGE; dx++) {
          const x = best.x + Math.round((best.w - tw) / 2) + dx;
          const y = best.y + Math.round((best.h - th) / 2) + dy;
          if (x < 0 || y < 0 || x + tw > w || y + th > h) continue;
          const patch2 = new Float32Array(tw * th);
          for (let j = 0; j < th; j++) {
            const ro = (y + j) * w + x;
            patch2.set(R.subarray(ro, ro + tw), j * tw);
          }
          if (stdOf(patch2, patch2.length) < 1) continue;
          const sc = pearson(T, patch2, tw * th);
          if (!fine || sc > fine.score) {
            fine = { score: sc, scale: s, x, y, w: tw, h: th };
          }
        }
      }
    }
  }
  if (!fine) {
    return {
      score: best.score,
      scale: best.scale,
      x: best.x,
      y: best.y,
      w: best.w,
      h: best.h,
      evidence: evidenceOf(R, w, best.x, best.y, best.w, best.h),
      dx: 0,
      dy: 0,
      sf: 0
    };
  }
  const fb = fine;
  const patch = new Float32Array(fb.w * fb.h);
  for (let j = 0; j < fb.h; j++) {
    const ro = (fb.y + j) * w + fb.x;
    patch.set(R.subarray(ro, ro + fb.w), j * fb.w);
  }
  const bestC = { score: fb.score, ds: 0, dx: 0, dy: 0 };
  if (stdOf(patch, patch.length) >= 1) {
    for (const ds of SUB_DS) {
      const sf2 = fb.scale + ds;
      if (sf2 <= 0.2) continue;
      for (const ddx of SUB_DXY) {
        for (const ddy of SUB_DXY) {
          if (ds === 0 && ddx === 0 && ddy === 0) continue;
          const Tc = sampleMap2D(maps.d, fb.w, fb.h, sf2, ddx, ddy);
          if (stdOf(Tc, Tc.length) < 3e-3) continue;
          const sc = pearson(Tc, patch, Tc.length);
          if (sc > bestC.score) {
            bestC.score = sc;
            bestC.ds = ds;
            bestC.dx = ddx;
            bestC.dy = ddy;
          }
        }
      }
    }
  }
  const sf = fb.scale + bestC.ds;
  return {
    score: fb.score,
    scale: fb.scale,
    x: fb.x,
    y: fb.y,
    w: fb.w,
    h: fb.h,
    evidence: evidenceOf(R, w, fb.x, fb.y, fb.w, fb.h),
    dx: bestC.dx,
    dy: bestC.dy,
    sf: sf > 0.3 && sf < 2.5 ? sf : 0
  };
}
function isStrong(det) {
  return det != null && det.score >= MIN_SCORE && det.evidence >= MIN_EVIDENCE;
}
function gaussianBlurRegion(reg, w, h, sigma) {
  const radius = Math.max(1, Math.ceil(sigma * 3));
  const ksize = radius * 2 + 1;
  const k = new Float32Array(ksize);
  let ksum = 0;
  for (let i = 0; i < ksize; i++) {
    const t = (i - radius) / sigma;
    k[i] = Math.exp(-0.5 * t * t);
    ksum += k[i];
  }
  for (let i = 0; i < ksize; i++) k[i] /= ksum;
  const tmp = new Float32Array(reg.length);
  const out = new Float32Array(reg.length);
  for (let c = 0; c < 3; c++) {
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let i = 0; i < ksize; i++) {
          const xx = Math.min(w - 1, Math.max(0, x + i - radius));
          s += k[i] * reg[(y * w + xx) * 3 + c];
        }
        tmp[(y * w + x) * 3 + c] = s;
      }
    }
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        let s = 0;
        for (let i = 0; i < ksize; i++) {
          const yy = Math.min(h - 1, Math.max(0, y + i - radius));
          s += k[i] * tmp[(yy * w + x) * 3 + c];
        }
        out[(y * w + x) * 3 + c] = s;
      }
    }
  }
  return out;
}
function normBackgroundGray(gray, w, h, inkMask) {
  const k = gaussKernel(BG_KSIZE, BG_SIGMA);
  const ksize = k.length;
  const radius = (ksize - 1) / 2;
  const tnum = new Float32Array(w * h);
  const tden = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    const row = y * w;
    for (let x = 0; x < w; x++) {
      let sn = 0;
      let sd = 0;
      for (let i = 0; i < ksize; i++) {
        const xx = Math.min(w - 1, Math.max(0, x + i - radius));
        const m = inkMask[row + xx] ? 0 : 1;
        sn += k[i] * gray[row + xx] * m;
        sd += k[i] * m;
      }
      tnum[row + x] = sn;
      tden[row + x] = sd;
    }
  }
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      let sn = 0;
      let sd = 0;
      for (let i = 0; i < ksize; i++) {
        const yy = Math.min(h - 1, Math.max(0, y + i - radius));
        sn += k[i] * tnum[yy * w + x];
        sd += k[i] * tden[yy * w + x];
      }
      out[y * w + x] = sn / Math.max(sd, 1e-3);
    }
  }
  return out;
}
function residualGain(cur, a, cPlanes, bw, bh) {
  const n = bw * bh;
  const gray = new Float32Array(n);
  const cg = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    gray[i] = (cur[i * 3] + cur[i * 3 + 1] + cur[i * 3 + 2]) / 3;
    cg[i] = (cPlanes[0][i] + cPlanes[1][i] + cPlanes[2][i]) / 3;
  }
  const ink = new Uint8Array(n);
  let nInk = 0;
  for (let i = 0; i < n; i++) {
    if (a[i] > INK_PIX) {
      ink[i] = 1;
      nInk++;
    }
  }
  if (nInk < 30) return 0;
  const best = normBackgroundGray(gray, bw, bh, ink);
  let num = 0;
  let den = 0;
  for (let i = 0; i < n; i++) {
    if (!ink[i]) continue;
    const inkT = a[i] * (cg[i] - best[i]);
    num += (gray[i] - best[i]) * inkT;
    den += inkT * inkT;
  }
  if (den < 1e-9) return 0;
  const g = num / den;
  return Math.max(-0.15, Math.min(0.95, g));
}
function inversePass(reg, a, cPlanes, gain) {
  const n = a.length;
  for (let i = 0; i < n; i++) {
    const ga = Math.max(-0.6, Math.min(0.95, a[i] * gain));
    const den = Math.max(1 - ga, ALPHA_FLOOR);
    for (let c = 0; c < 3; c++) {
      const p = i * 3 + c;
      reg[p] = (reg[p] - ga * cPlanes[c][i]) / den;
    }
  }
}
function badgeResidual(reg0, rgb, w, h, x1, y1, x2, y2) {
  const bw = x2 - x1;
  const bh = y2 - y1;
  let innerSum = 0;
  const innerN = bw * bh;
  for (let j = 0; j < bh; j++) {
    for (let i = 0; i < bw; i++) {
      const p = ((y1 + j) * w + x1 + i) * 3;
      innerSum += 0.299 * rgb[p] + 0.587 * rgb[p + 1] + 0.114 * rgb[p + 2];
    }
  }
  const M = 12;
  let ringSum = 0;
  let ringN = 0;
  for (let j = -M; j < bh + M; j++) {
    for (let i = -M; i < bw + M; i++) {
      if (i >= 0 && i < bw && j >= 0 && j < bh) continue;
      const X = x1 + i;
      const Y = y1 + j;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const p = (Y * w + X) * 3;
      ringSum += 0.299 * rgb[p] + 0.587 * rgb[p + 1] + 0.114 * rgb[p + 2];
      ringN++;
    }
  }
  if (!ringN || !innerN) return false;
  const innerAvg = innerSum / innerN;
  const ringAvg = ringSum / ringN;
  return innerAvg - ringAvg >= 12;
}
function inpaintBox(rgb, w, h, x1, y1, x2, y2) {
  const bw = x2 - x1;
  const bh = y2 - y1;
  const base = new Float32Array(bw * bh * 3);
  for (let j = 0; j < bh; j++) {
    for (let i = 0; i < bw; i++) {
      const X = x1 + i;
      const Y = y1 + j;
      const dt = Math.hypot(i, j) + 1;
      const db = Math.hypot(bw - 1 - i, bh - 1 - j) + 1;
      const dl = Math.hypot(i, bh - 1 - j) + 1;
      const dr = Math.hypot(bw - 1 - i, j) + 1;
      const top = ((y1 - 1) * w + X) * 3;
      const bot = ((y1 + bh) * w + X) * 3;
      const lef = (Y * w + x1 - 1) * 3;
      const rig = (Y * w + x1 + bw) * 3;
      const ws = 1 / dt + 1 / db + 1 / dl + 1 / dr;
      for (let c = 0; c < 3; c++) {
        base[(j * bw + i) * 3 + c] = (rgb[top + c] / dt + rgb[bot + c] / db + rgb[lef + c] / dl + rgb[rig + c] / dr) / ws;
      }
    }
  }
  const blurred = gaussianBlurRegion(base, bw, bh, 2);
  for (let j = 0; j < bh; j++) {
    for (let i = 0; i < bw; i++) {
      const p = (y1 + j) * w + x1 + i;
      for (let c = 0; c < 3; c++) {
        const v = blurred[(j * bw + i) * 3 + c];
        rgb[p * 3 + c] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
      }
    }
  }
}
function removeWatermarkRgb(rgb, w, h, det) {
  const maps = loadMaps();
  const x1 = Math.max(0, det.x);
  const y1 = Math.max(0, det.y);
  const x2 = Math.min(w, det.x + det.w);
  const y2 = Math.min(h, det.y + det.h);
  if (x2 <= x1 || y2 <= y1) return null;
  const bw = x2 - x1;
  const bh = y2 - y1;
  let a;
  let cPlanes;
  const useSub = det.dx !== 0 || det.dy !== 0 || det.sf > 0;
  if (useSub) {
    const sf = det.sf > 0 ? det.sf : det.scale;
    const ox = det.x + det.dx - x1;
    const oy = det.y + det.dy - y1;
    a = sampleMap2D(maps.a, bw, bh, sf, ox, oy);
    cPlanes = [];
    for (let c = 0; c < 3; c++) {
      const plane = new Float32Array(maps.w * maps.h);
      for (let i = 0; i < plane.length; i++) plane[i] = maps.c[i * 3 + c];
      cPlanes.push(sampleMap2D(plane, bw, bh, sf, ox, oy));
    }
  } else {
    const ax = x1 - det.x;
    const ay = y1 - det.y;
    const aFull = areaResize(maps.a, maps.w, maps.h, det.w, det.h);
    const aCrop = new Float32Array(bw * bh);
    for (let j = 0; j < bh; j++) {
      for (let i = 0; i < bw; i++) aCrop[j * bw + i] = aFull[(ay + j) * det.w + (ax + i)];
    }
    a = aCrop;
    cPlanes = [];
    for (let c = 0; c < 3; c++) {
      const plane = new Float32Array(maps.w * maps.h);
      for (let i = 0; i < plane.length; i++) plane[i] = maps.c[i * 3 + c];
      const rs = areaResize(plane, maps.w, maps.h, det.w, det.h);
      const crop = new Float32Array(bw * bh);
      for (let j = 0; j < bh; j++) {
        for (let i = 0; i < bw; i++) crop[j * bw + i] = rs[(ay + j) * det.w + (ax + i)];
      }
      cPlanes.push(crop);
    }
  }
  const reg = new Float32Array(bw * bh * 3);
  for (let j = 0; j < bh; j++) {
    const ro = ((y1 + j) * w + x1) * 3;
    for (let i = 0; i < bw * 3; i++) reg[j * bw * 3 + i] = rgb[ro + i];
  }
  const reg0 = Float32Array.from(reg);
  inversePass(reg, a, cPlanes, 1);
  for (let it = 0; it < AG_MAX; it++) {
    const g = residualGain(reg, a, cPlanes, bw, bh);
    if (g < AG_GAP) break;
    inversePass(reg, a, cPlanes, g * AG_DAMP);
  }
  if (DENOISE_SIGMA > 0) {
    const blur = gaussianBlurRegion(reg, bw, bh, DENOISE_SIGMA);
    for (let j = 0; j < bh; j++) {
      for (let i = 0; i < bw; i++) {
        if (a[j * bw + i] > DENOISE_ABOVE) {
          for (let c = 0; c < 3; c++) {
            const p = (j * bw + i) * 3 + c;
            reg[p] = blur[p];
          }
        }
      }
    }
  }
  if (badgeResidual(reg0, rgb, w, h, x1, y1, x2, y2)) {
    inpaintBox(rgb, w, h, x1, y1, x2, y2);
    return { x1, y1, x2, y2 };
  }
  for (let j = 0; j < bh; j++) {
    const ro = ((y1 + j) * w + x1) * 3;
    for (let i = 0; i < bw; i++) {
      const ink = a[j * bw + i] > INK_THRESHOLD;
      for (let c = 0; c < 3; c++) {
        const p = (j * bw + i) * 3 + c;
        const v = ink ? reg[p] : reg0[p];
        rgb[ro + i * 3 + c] = v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
      }
    }
  }
  return { x1, y1, x2, y2 };
}

// src/importer/pascal-wm-clean.ts
function grayOf(rgb, w, h) {
  const gray = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) {
    gray[i] = 0.299 * rgb[i * 3] + 0.587 * rgb[i * 3 + 1] + 0.114 * rgb[i * 3 + 2];
  }
  return gray;
}
function badgeResidualOf(rgb, w, h, det) {
  const x1 = Math.max(0, det.x);
  const y1 = Math.max(0, det.y);
  const x2 = Math.min(w, det.x + det.w);
  const y2 = Math.min(h, det.y + det.h);
  if (x2 <= x1 || y2 <= y1) return false;
  const bw = x2 - x1;
  const bh = y2 - y1;
  let innerSum = 0;
  const innerN = bw * bh;
  for (let j = 0; j < bh; j++) {
    for (let i = 0; i < bw; i++) {
      const p = ((y1 + j) * w + x1 + i) * 3;
      innerSum += 0.299 * rgb[p] + 0.587 * rgb[p + 1] + 0.114 * rgb[p + 2];
    }
  }
  const M = 12;
  let ringSum = 0;
  let ringN = 0;
  for (let j = -M; j < bh + M; j++) {
    for (let i = -M; i < bw + M; i++) {
      if (i >= 0 && i < bw && j >= 0 && j < bh) continue;
      const X = x1 + i;
      const Y = y1 + j;
      if (X < 0 || Y < 0 || X >= w || Y >= h) continue;
      const p = (Y * w + X) * 3;
      ringSum += 0.299 * rgb[p] + 0.587 * rgb[p + 1] + 0.114 * rgb[p + 2];
      ringN++;
    }
  }
  if (!ringN || !innerN) return false;
  const diff = innerSum / innerN - ringSum / ringN;
  return diff >= 10 && diff <= 60;
}
async function cleanPascalWatermark(buf) {
  const t0 = Date.now();
  const untouched = (status, score = null) => ({
    buf,
    mimetype: null,
    // خالی = همان mime ورودی (فراخواننده می‌داند)
    status,
    score,
    ms: Date.now() - t0
  });
  try {
    const sharp = (await import("sharp")).default;
    const meta = await sharp(buf).metadata().catch(() => null);
    if (!meta?.width || !meta?.height || meta.hasAlpha) {
      return untouched("not_found");
    }
    const { data, info } = await sharp(buf).toColourspace("srgb").removeAlpha().raw().toBuffer({ resolveWithObject: true });
    const w = info.width;
    const h = info.height;
    const rgb = new Uint8Array(w * h * 3);
    if (info.channels === 3) {
      rgb.set(data);
    } else if (info.channels === 1) {
      for (let i = 0; i < w * h; i++) {
        rgb[i * 3] = data[i];
        rgb[i * 3 + 1] = data[i];
        rgb[i * 3 + 2] = data[i];
      }
    } else {
      return untouched("not_found");
    }
    const det = await detectWatermark(grayOf(rgb, w, h), w, h);
    const score = det ? Math.round(det.score * 1e3) / 1e3 : null;
    const BORDER_SCORE = 0.35;
    const det2 = det;
    const borderBadge = det2 != null && det2.score >= BORDER_SCORE && badgeResidualOf(rgb, w, h, det2);
    if (!isStrong(det) && !borderBadge) {
      return untouched("not_found", score);
    }
    if (!isStrong(det) && det2 != null && borderBadge) {
      const { x, y, w: dw, h: dh } = det2;
      const px = dw;
      const py = dh;
      inpaintBox(
        rgb,
        w,
        h,
        Math.max(0, x - px),
        Math.max(0, y - py),
        Math.min(w, x + dw + px),
        Math.min(h, y + dh + py)
      );
      const cleanedBadge = await sharp(Buffer.from(rgb), { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 92, mozjpeg: true }).toBuffer();
      if (cleanedBadge.length) {
        return { buf: cleanedBadge, mimetype: "image/jpeg", status: "removed", score, ms: Date.now() - t0 };
      }
      return untouched("failed", score);
    }
    const box = removeWatermarkRgb(rgb, w, h, det);
    if (!box) {
      return untouched("failed", score);
    }
    const cleaned = await sharp(Buffer.from(rgb), { raw: { width: w, height: h, channels: 3 } }).jpeg({ quality: 92, mozjpeg: true }).toBuffer();
    if (!cleaned.length) {
      return untouched("failed", score);
    }
    return { buf: cleaned, mimetype: "image/jpeg", status: "removed", score, ms: Date.now() - t0 };
  } catch {
    return untouched("not_found");
  }
}

// scripts/reimport-buskool-images.ts
var MAIN_MAX_WIDTH = 1200;
var MAIN_MAX_BYTES = 500 * 1024;
var THUMB_MAX_WIDTH = 500;
var MAIN_QUALITY_STEPS = [78, 72, 66, 60, 54, 48];
var WM_TILE_W = 354;
var WM_TILE_H = 150;
var WM_OPACITY = 0.28;
var WM_ANGLE = -25;
var here = dirname(fileURLToPath(import.meta.url));
var ROOT = resolve(here, "..");
var argv = process.argv.slice(2);
var hasFlag = (n) => argv.includes(`--${n}`);
var optVal = (n) => {
  const hit = argv.find((a) => a.startsWith(`--${n}=`));
  return hit ? hit.split("=").slice(1).join("=") : void 0;
};
var DRY = hasFlag("dry");
var NO_BK_WM = hasFlag("no-wm");
var OUT_DIR = resolve(optVal("out") || join(ROOT, "image-restoration"));
var LIMIT = Number(optVal("limit")) || 0;
var ONLY = (optVal("only") || "").split(",").map((s) => s.trim()).filter(Boolean);
var CONC = Math.max(1, Number(optVal("concurrency")) || 4);
var DELAY_MS = Math.max(50, Number(optVal("delay")) || 500);
var NET_WAIT_MS = Math.max(1, Number(optVal("net-wait-min")) || 15) * 6e4;
var SELFTEST = optVal("selftest");
function readEnvFile(path) {
  const map = {};
  if (!existsSync(path)) return map;
  for (const raw of readFileSync(path, "utf8").split(/\r?\n/)) {
    const line = raw.trim();
    if (!line || line.startsWith("#")) continue;
    const m = /^([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)$/.exec(line);
    if (!m) continue;
    let v = m[2].trim();
    if (v.startsWith('"') && v.endsWith('"') || v.startsWith("'") && v.endsWith("'")) {
      v = v.slice(1, -1);
    }
    if (!(m[1] in map)) map[m[1]] = v;
  }
  return map;
}
var envMap = readEnvFile(join(ROOT, ".env"));
var DB_URL = envMap.APP_PROFILE === "local" ? envMap.LOCAL_DATABASE_URL || "mongodb://127.0.0.1:27017/megan_local" : envMap.DATABASE_URL || process.env.DATABASE_URL || "";
var IMACH_WM = !hasFlag("no-imach-wm") && String(envMap.WATERMARK_ENABLED ?? process.env.WATERMARK_ENABLED ?? "true").toLowerCase() !== "false";
var sleep = (ms) => new Promise((r) => setTimeout(r, ms));
var fmtMB = (b) => `${(b / 1024 / 1024).toFixed(1)}MB`;
var nowISO = () => (/* @__PURE__ */ new Date()).toISOString();
var sharp0 = () => import("sharp").then((m) => m.default);
var lastStart = 0;
var gateQ = Promise.resolve();
function rateGate() {
  const prev = gateQ;
  let release;
  gateQ = new Promise((r) => release = r);
  return prev.then(async () => {
    const wait = DELAY_MS - (Date.now() - lastStart);
    if (wait > 0) await sleep(wait);
    lastStart = Date.now();
    release();
  });
}
var BROWSER_HEADERS = {
  "user-agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
  accept: "image/avif,image/webp,image/apng,image/*,*/*;q=0.8",
  referer: "https://www.buskool.com/"
};
async function waitOnline() {
  const t0 = Date.now();
  while (Date.now() - t0 < NET_WAIT_MS) {
    try {
      const res = await fetch("https://www.buskool.com/robots.txt", {
        method: "HEAD",
        signal: AbortSignal.timeout(8e3),
        headers: BROWSER_HEADERS
      });
      if (res.ok || res.status < 500) return true;
    } catch {
    }
    process.stdout.write(`  \u23F3 \u0627\u06CC\u0646\u062A\u0631\u0646\u062A \u0642\u0637\u0639 \u0627\u0633\u062A \u2014 ${Math.round((Date.now() - t0) / 6e4)}/${NET_WAIT_MS / 6e4} \u062F\u0642\u06CC\u0642\u0647\u2026\r`);
    await sleep(1e4);
  }
  return false;
}
async function fetchImage(url) {
  let contentFails = 0;
  for (; ; ) {
    await rateGate();
    try {
      const res = await fetch(url, {
        signal: AbortSignal.timeout(2e4),
        headers: BROWSER_HEADERS,
        redirect: "follow"
      });
      if (!res.ok) throw Object.assign(new Error(`HTTP ${res.status}`), { content: res.status !== 429 && res.status !== 403 });
      const mime = (res.headers.get("content-type") ?? "").split(";")[0].trim().toLowerCase();
      if (!mime.startsWith("image/") && !mime.startsWith("binary/") && !mime.startsWith("application/octet-stream")) {
        throw Object.assign(new Error(`\u0628\u062F\u0648\u0646 \u0639\u06A9\u0633 (mime=${mime || "?"})`), { content: true });
      }
      const buf = Buffer.from(await res.arrayBuffer());
      if (buf.length === 0 || buf.length > 8 * 1024 * 1024) {
        throw Object.assign(new Error("\u062D\u062C\u0645 \u0646\u0627\u0645\u0639\u062A\u0628\u0631"), { content: true });
      }
      return { buf, mime };
    } catch (err) {
      if (err?.content) {
        if (++contentFails >= 2) return null;
        await sleep(700);
        continue;
      }
      if (!await waitOnline()) return null;
    }
  }
}
var wmTileCache = null;
async function watermarkTile() {
  wmTileCache ??= readFileSync(join(ROOT, "assets", "watermark-tile.png"));
  return wmTileCache;
}
async function watermarkLayer(w, h) {
  if (w < 160 || h < 120) return null;
  try {
    const sharp = await sharp0();
    const tw = Math.max(140, Math.min(520, Math.round(w * 0.45)));
    const th = Math.round(tw * WM_TILE_H / WM_TILE_W);
    const base = await sharp(await watermarkTile()).resize(tw, th).png().toBuffer();
    const fade = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${tw}" height="${th}"><rect width="100%" height="100%" fill="#000" fill-opacity="${WM_OPACITY}"/></svg>`
    );
    const tile = await sharp(base).composite([{ input: fade, blend: "dest-in" }]).png().toBuffer();
    const cx = Math.round(w / 2);
    const cy = Math.round(h / 2);
    const svg = Buffer.from(
      `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><image href="data:image/png;base64,${tile.toString("base64")}" x="${cx - Math.round(tw / 2)}" y="${cy - Math.round(th / 2)}" width="${tw}" height="${th}" transform="rotate(${WM_ANGLE} ${cx} ${cy})"/></svg>`
    );
    return await sharp(svg).png().toBuffer();
  } catch {
    return null;
  }
}
function fittedSize(meta, maxW, maxH) {
  const swap = (meta.orientation ?? 1) >= 5;
  const rw = (swap ? meta.height : meta.width) || maxW;
  const rh = (swap ? meta.width : meta.height) || maxH;
  const scale = Math.min(maxW / rw, maxH / rh, 1);
  return { w: Math.max(1, Math.round(rw * scale)), h: Math.max(1, Math.round(rh * scale)) };
}
var fmtOfKey = (key) => {
  if (/\.png$/i.test(key)) return "png";
  if (/\.webp$/i.test(key)) return "webp";
  return "jpeg";
};
async function encodeMain(buf, fmt, flatten, wm) {
  const sharp = await sharp0();
  const build = (quality) => {
    let p = sharp(buf).rotate().resize(MAIN_MAX_WIDTH, MAIN_MAX_WIDTH, { fit: "inside", withoutEnlargement: true });
    if (flatten) p = p.flatten({ background: "#ffffff" });
    if (wm) p = p.composite([{ input: wm, left: 0, top: 0 }]);
    return p.toFormat(
      fmt,
      fmt === "png" ? { compressionLevel: 9 } : fmt === "webp" ? { quality: quality ?? 84 } : { quality: quality ?? 84, mozjpeg: true }
    );
  };
  let out = await build(void 0).toBuffer();
  if (fmt !== "png" && out.length > MAIN_MAX_BYTES) {
    for (const q of MAIN_QUALITY_STEPS) {
      out = await build(q).toBuffer();
      if (out.length <= MAIN_MAX_BYTES) break;
    }
  }
  return out;
}
async function encodeThumb(buf, flatten, wm) {
  const sharp = await sharp0();
  let p = sharp(buf).rotate().resize(THUMB_MAX_WIDTH, THUMB_MAX_WIDTH, { fit: "inside", withoutEnlargement: true });
  if (flatten) p = p.flatten({ background: "#ffffff" });
  if (wm) p = p.composite([{ input: wm, left: 0, top: 0 }]);
  return p.toFormat("jpeg", { quality: 78, mozjpeg: true }).toBuffer();
}
function atomicWrite(absPath, data) {
  mkdirSync(dirname(absPath), { recursive: true });
  const part = `${absPath}.part`;
  writeFileSync(part, data);
  renameSync(part, absPath);
}
async function buildImages(buf, mimeIn, isBuskool, isProduct, keyExt) {
  const sharp = await sharp0();
  if (mimeIn === "image/gif") {
    buf = await sharp(buf).png().toBuffer();
  }
  let bkWm = "skipped";
  let bkWmScore = null;
  if (isBuskool && isProduct && !NO_BK_WM) {
    const wm = await cleanPascalWatermark(buf);
    bkWmScore = wm.score;
    bkWm = wm.status;
    if (wm.status === "removed") buf = wm.buf;
  }
  const meta = await sharp(buf).metadata().catch(() => null);
  const w = meta?.width ?? 0;
  const h = meta?.height ?? 0;
  const hasAlpha = !!meta?.hasAlpha;
  const flatten = keyExt === "jpeg" && hasAlpha;
  const useImachWm = IMACH_WM && isProduct;
  const mainFit = fittedSize(meta ?? {}, MAIN_MAX_WIDTH, MAIN_MAX_WIDTH);
  const wmMain = useImachWm ? await watermarkLayer(mainFit.w, mainFit.h) : null;
  const thumbFit = fittedSize(meta ?? {}, THUMB_MAX_WIDTH, THUMB_MAX_WIDTH);
  const wmThumb = useImachWm ? await watermarkLayer(thumbFit.w, thumbFit.h) : null;
  const main2 = await encodeMain(buf, keyExt, flatten, wmMain);
  const thumb = await encodeThumb(buf, flatten, wmThumb);
  return { main: main2, thumb, width: w, height: h, bkWm, bkWmScore, imachWm: !!wmMain };
}
var PROGRESS_PATH = join(OUT_DIR, "_progress.json");
var FAILED_PATH = join(OUT_DIR, "_failed.jsonl");
var progress = { startedAt: nowISO(), updatedAt: nowISO(), groups: {}, stats: { done: 0, skipped: 0, failed: 0, bytes: 0 } };
var lastProgressWrite = 0;
function loadExistingProgress() {
  if (!existsSync(PROGRESS_PATH)) return;
  try {
    const old = JSON.parse(readFileSync(PROGRESS_PATH, "utf8"));
    progress.groups = old.groups ?? {};
  } catch {
  }
}
function writeProgress(force = false) {
  if (!force && Date.now() - lastProgressWrite < 1e4) return;
  lastProgressWrite = Date.now();
  progress.updatedAt = nowISO();
  mkdirSync(OUT_DIR, { recursive: true });
  writeFileSync(PROGRESS_PATH, JSON.stringify(progress, null, 1));
}
function recordFailure(doc, reason) {
  mkdirSync(OUT_DIR, { recursive: true });
  appendFileSync(
    FAILED_PATH,
    JSON.stringify({ at: nowISO(), id: doc._id, related: `${doc.related_model}:${doc.related_id}`, key: doc.storage_key, url: doc.metadata?.originalUrl, reason }) + "\n"
  );
}
async function selftest() {
  const src = resolve(SELFTEST);
  if (!existsSync(src)) {
    console.error(`\u2717 \u0641\u0627\u06CC\u0644 \u0633\u0644\u0641\u200C\u062A\u0633\u062A \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F: ${src}`);
    process.exit(1);
  }
  const key = `users/selftest/products/0/gallery/sample.jpg`;
  console.log(`\u25B8 \u0633\u0644\u0641\u200C\u062A\u0633\u062A \u067E\u0627\u06CC\u067E\u200C\u0644\u0627\u06CC\u0646 (\u0628\u062F\u0648\u0646 \u062F\u06CC\u062A\u0627\u0628\u06CC\u0633) \u2014 \u0648\u0631\u0648\u062F\u06CC: ${src}`);
  console.log(`\u25B8 \u067E\u0627\u06A9\u200C\u0633\u0627\u0632\u06CC \u0648\u0627\u062A\u0631\u0645\u0627\u0631\u06A9 \u0628\u0627\u0633\u06A9\u0648\u0644: ${NO_BK_WM ? "\u062E\u0627\u0645\u0648\u0634" : "\u0631\u0648\u0634\u0646"} | \u0646\u0634\u0627\u0646 \u0627\u06CC\u0645\u0686: ${IMACH_WM ? "\u0631\u0648\u0634\u0646 (\u0641\u0642\u0637 Product)" : "\u062E\u0627\u0645\u0648\u0634"}`);
  const built = await buildImages(readFileSync(src), "image/jpeg", true, true, "jpeg");
  const outMain = join(OUT_DIR, key);
  atomicWrite(outMain, built.main);
  atomicWrite(join(OUT_DIR, `${key}.thumb.jpg`), built.thumb);
  console.log(`  \u0648\u0627\u062A\u0631\u0645\u0627\u0631\u06A9 \u0628\u0627\u0633\u06A9\u0648\u0644: ${built.bkWm}${built.bkWmScore != null ? ` (score=${built.bkWmScore})` : ""}`);
  console.log(`  \u0627\u0628\u0639\u0627\u062F: ${built.width}\xD7${built.height} | \u0646\u0634\u0627\u0646 \u0627\u06CC\u0645\u0686: ${built.imachWm ? "\u0646\u0634\u0633\u062A" : "\u0646\u0646\u0634\u06CC\u062F"}`);
  console.log(`  \u0627\u0635\u0644\u06CC: ${fmtMB(built.main.length)} \u2192 ${outMain}`);
  console.log(`  \u062A\u0627\u0645\u0628\u0646\u06CC\u0644: ${fmtMB(built.thumb.length)} \u2192 ${join(OUT_DIR, `${key}.thumb.jpg`)}`);
  console.log("\u2713 \u0633\u0644\u0641\u200C\u062A\u0633\u062A \u06A9\u0627\u0645\u0644 \u2014 \u0645\u0648\u062A\u0648\u0631 \u062F\u0627\u0646\u0644\u0648\u062F\u2192\u067E\u0627\u06A9\u200C\u0633\u0627\u0632\u06CC\u2192\u0627\u0646\u06A9\u0648\u062F \u0633\u0627\u0644\u0645 \u0627\u0633\u062A.");
}
async function main() {
  console.log("\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550");
  console.log("  \u0628\u0627\u0632\u0633\u0627\u0632\u06CC \u062A\u0635\u0627\u0648\u06CC\u0631 \u0627\u06CC\u0645\u067E\u0648\u0631\u062A\u200C\u0634\u062F\u0647 (\u0628\u0627\u0633\u06A9\u0648\u0644/\u062F\u06CC\u0645\u062A) \u2014 \u0628\u0639\u062F \u0627\u0632 \u062D\u0630\u0641 \u0628\u06A9\u062A \u0622\u0631\u0648\u0627\u0646");
  console.log(`  \u062E\u0631\u0648\u062C\u06CC: ${OUT_DIR}${DRY ? "  [\u062D\u0627\u0644\u062A \u062E\u0634\u06A9]" : ""}`);
  console.log(`  \u0648\u0627\u062A\u0631\u0645\u0627\u0631\u06A9 \u0628\u0627\u0633\u06A9\u0648\u0644: ${NO_BK_WM ? "\u062E\u0627\u0645\u0648\u0634" : "\u0631\u0648\u0634\u0646"} | \u0646\u0634\u0627\u0646 \u0627\u06CC\u0645\u0686: ${IMACH_WM ? "\u0631\u0648\u0634\u0646" : "\u062E\u0627\u0645\u0648\u0634"} | \u0647\u0645\u200C\u0632\u0645\u0627\u0646\u06CC: ${CONC} | \u06AF\u06CC\u062A \u0646\u0631\u062E: ${DELAY_MS}ms`);
  console.log("\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550");
  if (SELFTEST) return selftest();
  if (!/^mongodb(\+srv)?:\/\//.test(DB_URL)) {
    console.error(
      "\u2717 DATABASE_URL \u0645\u0639\u062A\u0628\u0631 \u067E\u06CC\u062F\u0627 \u0646\u0634\u062F (\u0628\u0627\u06CC\u062F \u0628\u0627 mongodb:// \u06CC\u0627 mongodb+srv:// \u0634\u0631\u0648\u0639 \u0634\u0648\u062F). .env \u0628\u06A9\u200C\u0627\u0646\u062F (\u06A9\u0646\u0627\u0631 \u0627\u06CC\u0646 \u0627\u0633\u06A9\u0631\u06CC\u067E\u062A\u060C \u062F\u0631 \u0631\u06CC\u0634\u0647\u0654 \u0631\u06CC\u067E\u0648) \u0644\u0627\u0632\u0645 \u0627\u0633\u062A \u0648 \u062F\u0631 Network Access \u0622\u0637\u0644\u0633 (cloud.mongodb.com) IP \u0641\u0639\u0644\u06CC \u062E\u0648\u062F\u062A\u0627\u0646 \u0631\u0627 \u0627\u0636\u0627\u0641\u0647 \u06A9\u0646\u06CC\u062F."
    );
    process.exit(1);
  }
  const client = new MongoClient(DB_URL, { serverSelectionTimeoutMS: 15e3 });
  await client.connect();
  const files = client.db().collection("File");
  const restorable = [];
  for await (const doc of files.find({ storage_key: { $exists: true, $ne: null }, "metadata.originalUrl": { $exists: true, $ne: null } }).sort({ related_model: 1, related_id: 1, created_at: 1 })) {
    restorable.push(doc);
  }
  const unrecoverable = await files.countDocuments({
    storage_key: { $exists: true, $ne: null },
    $or: [{ "metadata.originalUrl": { $exists: false } }, { "metadata.originalUrl": null }]
  });
  const groups = /* @__PURE__ */ new Map();
  for (const doc of restorable) {
    const gk = `${doc.related_model || "?"}:${doc.related_id || "staged"}`;
    let g = groups.get(gk);
    if (!g) groups.set(gk, g = { key: gk, model: doc.related_model || "?", id: String(doc.related_id || ""), rows: [], done: 0, skipped: 0, failed: 0, status: "pending" });
    g.rows.push(doc);
  }
  const pids = [...groups.values()].filter((g) => g.model === "Product" && g.id).map((g) => Number(g.id)).filter((n) => Number.isFinite(n));
  if (pids.length) {
    try {
      const products = client.db().collection("Product");
      for await (const p of products.find({ _id: { $in: pids } }).project({ product_name: 1 })) {
        const g = groups.get(`Product:${p._id}`);
        if (g) g.name = p.product_name;
      }
    } catch {
    }
  }
  let selected = [...groups.values()];
  if (ONLY.length) selected = selected.filter((g) => ONLY.includes(g.id));
  selected.sort((a, b) => (a.model === "Product" ? 0 : 1) - (b.model === "Product" ? 0 : 1) || Number(a.id || 0) - Number(b.id || 0));
  if (LIMIT > 0) selected = selected.slice(0, LIMIT);
  const bySource = {};
  let alreadyOnDisk = 0;
  let totalRows = 0;
  for (const g of selected) {
    for (const doc of g.rows) {
      totalRows++;
      const src = doc.metadata?.importedFrom || "\u0646\u0627\u0645\u0634\u062E\u0635";
      bySource[src] = (bySource[src] || 0) + 1;
      const mainPath = join(OUT_DIR, doc.storage_key);
      const thumbPath = doc.thumb_storage_key ? join(OUT_DIR, doc.thumb_storage_key) : null;
      if (existsSync(mainPath) && (!thumbPath || existsSync(thumbPath))) alreadyOnDisk++;
    }
  }
  console.log(`\u25B8 ${selected.length} \u06AF\u0631\u0648\u0647 (\u0622\u06AF\u0647\u06CC/\u06A9\u0627\u0631\u0628\u0631) \u0628\u0627 ${totalRows} \u062A\u0635\u0648\u06CC\u0631 \u0628\u0627\u0632\u0633\u0627\u0632\u06CC\u200C\u067E\u0630\u06CC\u0631`);
  for (const [src, n] of Object.entries(bySource)) console.log(`   \u2013 ${src}: ${n} \u0641\u0627\u06CC\u0644`);
  console.log(`\u25B8 ${alreadyOnDisk} \u0641\u0627\u06CC\u0644 \u0627\u0632 \u0642\u0628\u0644 \u0631\u0648\u06CC \u062F\u06CC\u0633\u06A9 \u0647\u0633\u062A \u2014 \u0631\u062F \u0645\u06CC\u200C\u0634\u0648\u0646\u062F (\u0627\u062F\u0627\u0645\u0647\u0654 \u0627\u062C\u0631\u0627\u06CC \u0642\u0628\u0644\u06CC)`);
  console.log(`\u25B8 \u26A0 ${unrecoverable} \u0641\u0627\u06CC\u0644\u0650 \u062F\u0627\u0631\u0627\u06CC \u06A9\u0644\u06CC\u062F \u0622\u0631\u0648\u0627\u0646 \xAB\u0633\u0631\u0686\u0634\u0645\u0647\u0654 \u062E\u0627\u0631\u062C\u06CC \u0646\u062F\u0627\u0631\u062F\xBB (\u0622\u067E\u0644\u0648\u062F \u0645\u0633\u062A\u0642\u06CC\u0645 \u06A9\u0627\u0631\u0628\u0631\u0627\u0646 \u0648 \u0642\u062F\u06CC\u0645\u06CC\u200C\u0647\u0627) \u2014 \u0627\u0632 \u0627\u06CC\u0646 \u0645\u0633\u06CC\u0631 \u0628\u0627\u0632\u0633\u0627\u0632\u06CC \u0646\u0645\u06CC\u200C\u0634\u0648\u0646\u062F.`);
  if (DRY) {
    console.log("\n[\u062D\u0627\u0644\u062A \u062E\u0634\u06A9] \u062F\u0627\u0646\u0644\u0648\u062F\u06CC \u0627\u0646\u062C\u0627\u0645 \u0646\u0634\u062F. \u0628\u0631\u0627\u06CC \u0634\u0631\u0648\u0639 \u0648\u0627\u0642\u0639\u06CC \u0647\u0645\u06CC\u0646 \u062F\u0633\u062A\u0648\u0631 \u0631\u0627 \u0628\u062F\u0648\u0646 --dry \u0628\u0632\u0646\u06CC\u062F.");
    await client.close();
    return;
  }
  loadExistingProgress();
  mkdirSync(OUT_DIR, { recursive: true });
  const queue = [];
  for (const g of selected) for (const doc of g.rows) queue.push({ doc, group: g });
  let idx = 0;
  const bumpGroup = (g) => {
    const closed = g.done + g.skipped + g.failed;
    g.status = closed >= g.rows.length ? g.failed ? g.done + g.skipped ? "partial" : "failed" : "done" : "active";
    progress.groups[g.key] = {
      name: g.name || g.id,
      model: g.model,
      total: g.rows.length,
      done: g.done,
      skipped: g.skipped,
      failed: g.failed,
      status: g.status,
      updatedAt: nowISO()
    };
  };
  async function worker() {
    for (; ; ) {
      const i = idx++;
      if (i >= queue.length) return;
      const { doc, group } = queue[i];
      const mainKey = doc.storage_key;
      const thumbKey = doc.thumb_storage_key || null;
      const mainPath = join(OUT_DIR, mainKey);
      const thumbPath = thumbKey ? join(OUT_DIR, thumbKey) : null;
      if (existsSync(mainPath) && (!thumbPath || existsSync(thumbPath))) {
        group.skipped++;
        progress.stats.skipped++;
        bumpGroup(group);
        continue;
      }
      const url = doc.metadata.originalUrl;
      const isBuskool = doc.metadata?.importedFrom === "buskool" || /buskool/i.test(url);
      const isProduct = doc.related_model === "Product";
      try {
        const dl = await fetchImage(url);
        if (!dl) throw new Error("\u062F\u0627\u0646\u0644\u0648\u062F \u0646\u0627\u0645\u0648\u0641\u0642 (\u0633\u0631\u0686\u0634\u0645\u0647 \u062C\u0648\u0627\u0628 \u0646\u062F\u0627\u062F)");
        const fmt = fmtOfKey(mainKey);
        const built = await buildImages(dl.buf, dl.mime, isBuskool, isProduct, fmt);
        atomicWrite(mainPath, built.main);
        if (thumbPath) atomicWrite(thumbPath, built.thumb);
        group.done++;
        progress.stats.done++;
        progress.stats.bytes += built.main.length + (built.thumb?.length ?? 0);
        const n = progress.stats.done + progress.stats.skipped;
        if (n % 10 === 0) {
          console.log(`  \u2713 ${n}/${queue.length} | \u0622\u062E\u0631\u06CC\u0646: ${group.name || group.id} \u2192 ${mainKey} (${built.bkWm === "removed" ? "\u0648\u0627\u062A\u0631\u0645\u0627\u0631\u06A9 \u0628\u0627\u0633\u06A9\u0648\u0644 \u067E\u0627\u06A9 \u0634\u062F" : built.bkWm === "failed" ? "\u26A0 \u0648\u0627\u062A\u0631\u0645\u0627\u0631\u06A9 \u067E\u0627\u06A9 \u0646\u0634\u062F" : "\u0628\u062F\u0648\u0646 \u0648\u0627\u062A\u0631\u0645\u0627\u0631\u06A9"})`);
        }
      } catch (err) {
        group.failed++;
        progress.stats.failed++;
        recordFailure(doc, err?.message || String(err));
        console.log(`  \u2717 ${mainKey}: ${err?.message || err}`);
      }
      bumpGroup(group);
      writeProgress();
    }
  }
  const t0 = Date.now();
  await Promise.all(Array.from({ length: Math.min(CONC, queue.length) }, worker));
  writeProgress(true);
  await client.close();
  const dt = Math.round((Date.now() - t0) / 1e3);
  const st = progress.stats;
  const gm = [...groups.values()].filter((g) => selected.includes(g));
  const groupsDone = gm.filter((g) => g.status === "done").length;
  const groupsPartial = gm.filter((g) => g.status === "partial" || g.status === "failed").length;
  console.log("\n\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550\u2550");
  console.log(`\u2713 \u067E\u0627\u06CC\u0627\u0646 \u062F\u0631 ${Math.floor(dt / 60)}\u062F\u0642\u06CC\u0642\u0647 ${dt % 60}\u062B\u0627\u0646\u06CC\u0647`);
  console.log(`  \u0633\u0627\u062E\u062A\u0647\u200C\u0634\u062F\u0647: ${st.done} (${fmtMB(st.bytes)}) | \u0627\u0632 \u0642\u0628\u0644 \u0645\u0648\u062C\u0648\u062F: ${st.skipped} | \u0634\u06A9\u0633\u062A: ${st.failed}`);
  console.log(`  \u06AF\u0631\u0648\u0647\u200C\u0647\u0627: ${groupsDone} \u06A9\u0627\u0645\u0644${groupsPartial ? ` | ${groupsPartial} \u0646\u0627\u0642\u0635 (\u0644\u06CC\u0633\u062A \u062F\u0631 _failed.jsonl)` : ""}`);
  console.log(`  \u06AF\u0632\u0627\u0631\u0634 \u06A9\u0627\u0645\u0644: ${PROGRESS_PATH}`);
  if (st.failed > 0) console.log(`  \u0634\u06A9\u0633\u062A\u200C\u0647\u0627: ${FAILED_PATH} \u2014 \u062F\u0648\u0628\u0627\u0631\u0647 \u0627\u062C\u0631\u0627 \u06A9\u0646\u06CC\u062F \u062A\u0627 \u0641\u0642\u0637 \u0647\u0645\u06CC\u0646\u200C\u0647\u0627 \u062F\u0648\u0628\u0627\u0631\u0647 \u0627\u0645\u062A\u062D\u0627\u0646 \u0634\u0648\u0646\u062F.`);
  if (st.done + st.skipped >= queue.length) {
    console.log("\n\u25B8 \u0645\u0631\u062D\u0644\u0647\u0654 \u0628\u0639\u062F \u2014 \u0642\u062F\u0645\u200C\u0647\u0627\u06CC ZIP \u0648 \u0622\u067E\u0644\u0648\u062F \u067E\u0627\u0631\u0633\u200C\u067E\u06A9:");
    console.log("  \u0648\u06CC\u0646\u062F\u0648\u0632 : Compress-Archive -Path image-restoration\\users -DestinationPath images-backup.zip");
    console.log("  \u0644\u06CC\u0646\u0648\u06A9\u0633 : tar -caf images-backup.zip -C image-restoration users");
    console.log("  \u0633\u067E\u0633 ZIP \u0631\u0627 \u0631\u0648\u06CC \u0633\u0631\u0648\u0631 \u0628\u0628\u0631\u06CC\u062F \u0648: node scripts/restore-images-to-arvan.mjs --dir=image-restoration");
  }
}
process.on("SIGINT", () => {
  writeProgress(true);
  console.log("\n\u23F8 \u0645\u062A\u0648\u0642\u0641 \u0634\u062F \u2014 \u067E\u06CC\u0634\u0631\u0641\u062A \u0630\u062E\u06CC\u0631\u0647 \u0634\u062F. \u062F\u0648\u0628\u0627\u0631\u0647 \u0627\u062C\u0631\u0627 \u06A9\u0646\u06CC\u062F\u061B \u0627\u0632 \u0647\u0645\u0627\u0646\u200C\u062C\u0627 \u0627\u062F\u0627\u0645\u0647 \u0645\u06CC\u200C\u06CC\u0627\u0628\u062F.");
  process.exit(130);
});
main().catch((e) => {
  console.error("\u2717 \u062E\u0637\u0627\u06CC \u06A9\u0634\u0646\u062F\u0647:", e?.message || e);
  process.exit(1);
});
