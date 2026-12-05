import { describe, expect, test } from "bun:test";
import { hoy } from "../../src/Contexts/Shared/domain/Fecha";
import {
  edadEn,
  esAnioVehiculo,
  esCedulaEcuatoriana,
  esDocumentoChofer,
  esFechaReal,
  esIdentificacionTributaria,
  esMotivo,
  esNombrePersona,
  esNumeroContenedor,
  esPlaca,
  esRucEcuatoriano,
  esTelefono,
  esVin,
  normalizarTexto,
  tieneLetras,
} from "../../src/Contexts/Shared/domain/Validaciones";

const anioActual = Number(hoy().slice(0, 4));

describe("esFechaReal", () => {
  test("acepta fechas del calendario, también 29 de febrero bisiesto", () => {
    for (const f of ["2026-02-28", "2028-02-29", "2026-12-31", "1990-01-01"]) expect(esFechaReal(f)).toBe(true);
  });
  test("rechaza días y meses inexistentes y formatos distintos", () => {
    for (const f of [
      "2026-02-31",
      "2027-02-29",
      "2026-13-01",
      "2026-00-10",
      "2026-04-31",
      "2026-1-1",
      "01/02/2026",
      "",
    ])
      expect(esFechaReal(f)).toBe(false);
  });
});

describe("esCedulaEcuatoriana", () => {
  test("acepta cédulas con dígito verificador correcto", () => {
    for (const c of ["0400791281", "1700000001", "1700000019", "1712345675", "1000000008", "3000000004"])
      expect(esCedulaEcuatoriana(c)).toBe(true);
  });
  test("rechaza verificador, provincia, tercer dígito y longitud inválidos", () => {
    for (const c of [
      "1712345678",
      "1000000001",
      "0400791282",
      "2500000001",
      "0000000000",
      "1792345675",
      "170000000",
      "17000000011",
      "17000000a1",
      "",
    ])
      expect(esCedulaEcuatoriana(c)).toBe(false);
  });
});

describe("esRucEcuatoriano", () => {
  test("persona natural: cédula válida más establecimiento", () => {
    expect(esRucEcuatoriano("0400791281001")).toBe(true);
    expect(esRucEcuatoriano("1700000001002")).toBe(true);
  });
  test("sociedad pública (6) y privada (9)", () => {
    expect(esRucEcuatoriano("1760001550001")).toBe(true);
    expect(esRucEcuatoriano("0990000000001")).toBe(true);
    expect(esRucEcuatoriano("1790000000001")).toBe(true);
  });
  test("rechaza establecimiento 000, cédula inválida, provincia y tercer dígito 7 u 8", () => {
    expect(esRucEcuatoriano("0400791281000")).toBe(false);
    expect(esRucEcuatoriano("1712345678001")).toBe(false);
    expect(esRucEcuatoriano("9990000000001")).toBe(false);
    expect(esRucEcuatoriano("1770000000001")).toBe(false);
    expect(esRucEcuatoriano("1780000000001")).toBe(false);
    expect(esRucEcuatoriano("1")).toBe(false);
    expect(esRucEcuatoriano("179000000000")).toBe(false);
  });
});

describe("esIdentificacionTributaria", () => {
  test("acepta RUC y cédula ecuatorianos válidos", () => {
    expect(esIdentificacionTributaria("1790000000001")).toBe(true);
    expect(esIdentificacionTributaria("0400791281")).toBe(true);
  });
  test("acepta identificaciones extranjeras", () => {
    expect(esIdentificacionTributaria("9005984082")).toBe(true);
    expect(esIdentificacionTributaria("NIT-900598408")).toBe(true);
    expect(esIdentificacionTributaria("AB123")).toBe(true);
  });
  test("rechaza RUC o cédula ecuatoriana mal formados y textos fuera de formato", () => {
    expect(esIdentificacionTributaria("1790000000000")).toBe(false);
    expect(esIdentificacionTributaria("1712345678")).toBe(false);
    expect(esIdentificacionTributaria("1")).toBe(false);
    expect(esIdentificacionTributaria("ABCD")).toBe(false);
    expect(esIdentificacionTributaria("AB 12345")).toBe(false);
    expect(esIdentificacionTributaria("A".repeat(21))).toBe(false);
  });
});

describe("esTelefono", () => {
  test("acepta 7 a 15 dígitos con separadores y + al inicio", () => {
    for (const t of ["0991234567", "+593 99 123 4567", "(02) 245-6789", "2456789"]) expect(esTelefono(t)).toBe(true);
  });
  test("rechaza pocos o muchos dígitos, letras y + fuera del inicio", () => {
    for (const t of ["0999", "1234567890123456", "099abc4567", "099+1234567", "", "()- "])
      expect(esTelefono(t)).toBe(false);
  });
});

describe("esNombrePersona y tieneLetras", () => {
  test("nombres con tildes, ñ y puntos", () => {
    for (const n of ["Ana", "Ñusta Pérez", "Ing. Johann Benítez", "Mª José"]) expect(esNombrePersona(n)).toBe(true);
  });
  test("rechaza dígitos y menos de dos letras", () => {
    for (const n of ["A", "J1", "Juan 2", "123", "- -", ""]) expect(esNombrePersona(n)).toBe(false);
  });
  test("tieneLetras pide al menos una letra", () => {
    expect(tieneLetras("Cuenca 2")).toBe(true);
    expect(tieneLetras("Ñ")).toBe(true);
    expect(tieneLetras("12345")).toBe(false);
    expect(tieneLetras("- . ,")).toBe(false);
    expect(tieneLetras("")).toBe(false);
  });
  test("esMotivo pide 5 caracteres y letras", () => {
    expect(esMotivo("Vía cerrada")).toBe(true);
    expect(esMotivo("  ok  ")).toBe(false);
    expect(esMotivo("12345")).toBe(false);
    expect(esMotivo("")).toBe(false);
  });
});

describe("esPlaca", () => {
  test("Ecuador por defecto o por país, sin importar mayúsculas ni tildes", () => {
    for (const [placa, pais] of [
      ["ABC-1234", null],
      ["abc1234", "Ecuador"],
      ["PBQ-123", ""],
      ["HBY0506", "ECUADOR"],
      ["CR0208", null],
    ] as const)
      expect(esPlaca(placa, pais)).toBe(true);
  });
  test("Ecuador rechaza formatos que no son AAA-1234 ni AA-1234 (remolques)", () => {
    for (const placa of ["OK-1", "A-1234", "ABCD-123", "ABC-12", "ABC-12345", "123-ABCD", ""])
      expect(esPlaca(placa, "Ecuador")).toBe(false);
  });
  test("otro país pide 4 a 10 caracteres con algún dígito", () => {
    expect(esPlaca("ABC123", "Colombia")).toBe(true);
    expect(esPlaca("cr-0208", "Perú")).toBe(true);
    expect(esPlaca("ABCDEF", "Colombia")).toBe(false);
    expect(esPlaca("A1", "Colombia")).toBe(false);
    expect(esPlaca("ABC 123", "Colombia")).toBe(false);
    expect(esPlaca("ABCDEFGHI12", "Colombia")).toBe(false);
  });
});

describe("esAnioVehiculo, esVin y esNumeroContenedor", () => {
  test("año entre 1950 y el año que viene", () => {
    for (const a of ["1950", "2008", String(anioActual), String(anioActual + 1)]) expect(esAnioVehiculo(a)).toBe(true);
    for (const a of ["1949", String(anioActual + 2), "99", "20199", "abcd", ""]) expect(esAnioVehiculo(a)).toBe(false);
  });
  test("VIN de 17 caracteres sin I, O ni Q y en mayúsculas", () => {
    expect(esVin("YV2RT40A5KA123456")).toBe(true);
    expect(esVin("yv2rt40a5ka123456")).toBe(false);
    expect(esVin("YV2RT40A5KA12345")).toBe(false);
    expect(esVin("YV2RT40A5KA12345I")).toBe(false);
    expect(esVin("YV2RT40A5KA12345O")).toBe(false);
    expect(esVin("YV2RT40A5KA12345Q")).toBe(false);
  });
  test("contenedor ISO 6346: tres letras, U, J o Z y siete dígitos", () => {
    for (const c of ["MSKU1234567", "TGHJ7654321", "ABCZ0000001"]) expect(esNumeroContenedor(c)).toBe(true);
    for (const c of ["MSKA1234567", "MSKU123456", "MSK1234567", "msku1234567", "MSKU12345678"])
      expect(esNumeroContenedor(c)).toBe(false);
  });
});

describe("edadEn", () => {
  test("cuenta años cumplidos", () => {
    expect(edadEn("2000-06-15", "2026-06-14")).toBe(25);
    expect(edadEn("2000-06-15", "2026-06-15")).toBe(26);
    expect(edadEn("2000-06-15", "2026-12-31")).toBe(26);
    expect(edadEn("2008-12-05", "2026-12-04")).toBe(17);
    expect(edadEn("2008-12-05", "2026-12-05")).toBe(18);
  });
});

describe("esDocumentoChofer y normalizarTexto", () => {
  test("el documento depende del tipo", () => {
    expect(esDocumentoChofer("CEDULA", "0400791281")).toBe(true);
    expect(esDocumentoChofer("CEDULA", "1712345678")).toBe(false);
    expect(esDocumentoChofer("PASAPORTE", "AB123456")).toBe(true);
    expect(esDocumentoChofer("PASAPORTE", "AB-12")).toBe(false);
    expect(esDocumentoChofer("OTRO", "CO-123")).toBe(true);
    expect(esDocumentoChofer("OTRO", "AB")).toBe(false);
  });
  test("normalizarTexto ignora mayúsculas, tildes y espacios", () => {
    expect(normalizarTexto("  Tulcán   ")).toBe(normalizarTexto("tulcan"));
    expect(normalizarTexto("Manta, Ecuador")).toBe("manta, ecuador");
  });
});
