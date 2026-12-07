import { hashClave } from "../../../Parametros/Accesos/domain/Clave";
import { CATALOGO_PERMISOS, PERMISOS_POR_ROL } from "../../../Parametros/Accesos/domain/Permisos";
import { ahora, anio, hoy, sumarDias } from "../../domain/Fecha";
import type { Db } from "./db";
import * as t from "./schema";

/** Contraseña de los usuarios de la semilla (solo demostración y desarrollo). */
export const CLAVE_DEMO = process.env.SEED_CLAVE ?? "Transporte2026";

/**
 * Valores iniciales del «modelo flexible» del PRD. La empresa los reemplaza en el sprint 0
 * desde las pantallas de parametrización; nada de esto está fijo en el código.
 */
export async function sembrar(db: Db, opciones: { conEjemplo?: boolean; hoy?: string } = {}) {
  const yaSembrado = await db.select().from(t.permisos).limit(1);
  if (yaSembrado.length) return false;
  const fecha = opciones.hoy ?? hoy();
  const momento = ahora();
  const en = (dias: number) => sumarDias(fecha, dias);

  await db.transaction(async (tx) => {
    // ---------- Accesos ----------
    await tx.insert(t.permisos).values(
      CATALOGO_PERMISOS.map(([codigo, modulo, accion, descripcion], i) => ({
        codigo,
        modulo,
        accion,
        descripcion,
        orden: i + 1,
        sistema: true,
      })),
    );
    const rolIds: Record<string, number> = {};
    for (const [codigo, rol] of Object.entries(PERMISOS_POR_ROL)) {
      const [fila] = await tx
        .insert(t.roles)
        .values({ codigo, nombre: rol.nombre, descripcion: rol.descripcion, actualizadoEn: momento })
        .returning();
      if (!fila) throw new Error("rol");
      rolIds[codigo] = fila.id;
      await tx.insert(t.rolPermisos).values(rol.permisos.map((permiso) => ({ rolId: fila.id, permiso })));
    }
    const usuarios = [
      {
        nombre: "Ing. Johann Benítez",
        cedula: "1700000001",
        correo: "gerencia@transbolivariana.test",
        cargo: "Subgerente",
        roles: ["GERENCIA"],
      },
      {
        nombre: "Andrea Comercial",
        cedula: "1700000019",
        correo: "comercial@transbolivariana.test",
        cargo: "Comercial",
        roles: ["COMERCIAL"],
      },
      {
        nombre: "Marco Coordinador",
        cedula: "1700000027",
        correo: "operaciones@transbolivariana.test",
        cargo: "Coordinador logístico",
        roles: ["OPERACIONES"],
      },
      {
        nombre: "Lucía Asistente",
        cedula: "1700000035",
        correo: "asistente@transbolivariana.test",
        cargo: "Asistente de operaciones",
        roles: ["COMERCIAL", "OPERACIONES"],
      },
    ];
    const usuarioIds: number[] = [];
    // La misma contraseña de demostración para todos; en un despliegue real se restablece (scripts/clave.ts).
    const claveHash = await hashClave(CLAVE_DEMO);
    for (const { roles: susRoles, ...u } of usuarios) {
      const [fila] = await tx
        .insert(t.usuarios)
        .values({ ...u, claveHash, creadoEn: momento })
        .returning();
      if (!fila) throw new Error("usuario");
      usuarioIds.push(fila.id);
      await tx.insert(t.usuarioRoles).values(susRoles.map((r) => ({ usuarioId: fila.id, rolId: rolIds[r] as number })));
    }

    // ---------- Catálogos ----------
    const clases = [
      "GENERAL:General",
      "FRAGIL:Frágil",
      "PALETIZADA:Paletizada",
      "GRANEL:Granel",
      "REFRIGERADA:Refrigerada",
      "PELIGROSA:Peligrosa",
    ];
    await tx.insert(t.clasesCarga).values(
      clases.map((c, i) => {
        const [codigo, nombre] = c.split(":") as [string, string];
        return { codigo, nombre, orden: i + 1 };
      }),
    );
    await tx.insert(t.impuestos).values([
      { servicio: "INTERNACIONAL", porcentaje: "0.00", vigenteDesde: `${anio(fecha)}-01-01`, actualizadoEn: momento },
      // Lo fija Contabilidad; mientras tanto no se cotizan rutas nacionales.
      { servicio: "NACIONAL", porcentaje: null, vigenteDesde: `${anio(fecha)}-01-01`, actualizadoEn: momento },
    ]);

    // ---------- Rutas y tarifas ----------
    // El catálogo base de localidades lo cargan las migraciones 0002_localidades y 0003_paradas.
    const lugares = await tx.select().from(t.localidades);
    const lugar = (ciudad: string) => {
      const l = lugares.find((x) => x.ciudad === ciudad);
      if (!l) throw new Error(`localidad ${ciudad}`);
      return l.id;
    };
    const [mantaCali] = await tx
      .insert(t.rutas)
      .values({
        nombre: "Manta → Cali",
        origenId: lugar("Manta"),
        destinoId: lugar("Cali"),
        intermedioIds: [lugar("Tulcán"), lugar("Rumichaca"), lugar("Ipiales")],
        origen: "Manta",
        destino: "Cali",
        tramos: ["Manta", "Tulcán", "Rumichaca", "Ipiales", "Cali"],
        servicio: "INTERNACIONAL",
        frontera: "Rumichaca",
        operacion: "PROPIA",
        transitoDias: 7,
        paradas: 9,
        preferida: true,
        actualizadoEn: momento,
      })
      .returning();
    await tx.insert(t.rutas).values({
      nombre: "Tulcán → Guayaquil",
      origenId: lugar("Tulcán"),
      destinoId: lugar("Guayaquil"),
      origen: "Tulcán",
      destino: "Guayaquil",
      tramos: ["Tulcán", "Guayaquil"],
      servicio: "NACIONAL",
      operacion: "PROPIA",
      preferida: true,
      actualizadoEn: momento,
    });

    const [furgon] = await tx
      .insert(t.tiposVehiculo)
      .values({
        nombre: "Tractocamión + furgón cerrado",
        carroceria: "Furgón cerrado",
        clasesPermitidas: ["GENERAL", "FRAGIL", "PALETIZADA"],
        habilitableInternacional: true,
        actualizadoEn: momento,
      })
      .returning();
    const [plataforma] = await tx
      .insert(t.tiposVehiculo)
      .values({
        nombre: "Tractocamión + plataforma",
        carroceria: "Plataforma",
        clasesPermitidas: ["GENERAL", "PALETIZADA"],
        habilitableInternacional: true,
        actualizadoEn: momento,
      })
      .returning();
    await tx.insert(t.tiposVehiculo).values({
      nombre: "Camión turbo",
      carroceria: "Turbo",
      clasesPermitidas: ["GENERAL"],
      habilitableInternacional: false,
      actualizadoEn: momento,
    });
    if (!mantaCali || !furgon || !plataforma) throw new Error("parámetros");

    const [tarifa] = await tx
      .insert(t.tarifas)
      .values({
        rutaId: mantaCali.id,
        tipoVehiculoId: furgon.id,
        valor: "1830.00",
        vigenciaDesde: `${anio(fecha)}-01-01`,
        actualizadoPor: usuarioIds[0],
        actualizadoEn: momento,
      })
      .returning();
    if (!tarifa) throw new Error("tarifa");
    await tx.insert(t.tarifaHistorial).values({
      tarifaId: tarifa.id,
      valorAnterior: null,
      valorNuevo: "1830.00",
      vigenciaDesde: tarifa.vigenciaDesde,
      usuarioId: usuarioIds[0] as number,
      fecha: momento,
    });

    // ---------- Documentos obligatorios ----------
    const tiposDoc = [
      ["MATRICULA", "Matrícula", "UNIDAD", false, true],
      ["REVISION_TECNICA", "Revisión técnica", "UNIDAD", false, true],
      ["PERMISO_OPERACION_UNIDAD", "Permiso de operación", "UNIDAD", false, true],
      ["POLIZA_UNIDAD", "Póliza de seguro", "UNIDAD", false, true],
      ["HABILITACION_CAN", "Habilitación CAN (CHEC / CRU)", "UNIDAD", true, true],
      ["COR_MTOP", "Certificado COR / MTOP", "UNIDAD", false, true],
      ["GPS", "GPS operativo", "UNIDAD", false, false],
      ["BOTON_PANICO", "Botón de pánico operativo", "UNIDAD", false, false],
      ["CEDULA", "Cédula de identidad o pasaporte", "CHOFER", false, true],
      ["LICENCIA", "Licencia profesional", "CHOFER", false, true],
      ["CERT_MEDICO", "Certificado médico ocupacional", "CHOFER", false, true],
      ["CREDENCIAL", "Credencial de la empresa", "CHOFER", false, true],
      ["IESS", "Afiliación al IESS", "CHOFER", false, false],
      ["PERMISO_INTERNACIONAL", "Permiso para transporte internacional", "CHOFER", true, true],
      ["BASC", "Capacitación BASC", "CHOFER", false, true],
      ["SEGURIDAD_VIAL", "Capacitación en seguridad vial", "CHOFER", false, true],
      ["COMPROMISO_SEGURIDAD", "Compromiso de seguridad firmado", "CHOFER", false, true],
      ["RUC", "RUC", "TRANSPORTISTA", false, false],
      ["PERMISO_OPERACION", "Permiso de operación", "TRANSPORTISTA", false, true],
      ["POLIZA_TRANSPORTISTA", "Póliza de responsabilidad civil", "TRANSPORTISTA", false, true],
      // Los 9 documentos del formato 4 · Registro cliente
      ["CLI_RUC", "Fotocopia del RUC", "CLIENTE", false, false],
      ["CLI_CEDULA_REPRESENTANTE", "Cédula del representante legal o persona natural", "CLIENTE", false, true],
      ["CLI_CERTIFICACIONES", "Certificaciones OEA, ISO o BASC vigentes", "CLIENTE", false, true],
      ["CLI_CERTIFICACION_BANCARIA", "Certificación bancaria", "CLIENTE", false, true],
      ["CLI_IESS", "Certificado de cumplimiento de obligaciones con el IESS", "CLIENTE", false, true],
      ["CLI_SERVICIO_BASICO", "Recibo de un servicio básico", "CLIENTE", false, false],
      ["CLI_NOMBRAMIENTO", "Nombramiento del representante legal", "CLIENTE", false, true],
      ["CLI_ACCIONISTAS", "Nómina actualizada de accionistas o socios", "CLIENTE", false, false],
      ["CLI_FORMULARIO_CALIFICACION", "Formulario de calificación de clientes", "CLIENTE", false, false],
    ] as const;
    const tipoDocIds: Record<string, number> = {};
    for (const [i, [codigo, nombre, aplicaA, soloInternacional, conVencimiento]] of tiposDoc.entries()) {
      const [fila] = await tx
        .insert(t.tiposDocumento)
        .values({
          codigo,
          nombre,
          aplicaA,
          obligatorio: true,
          soloInternacional,
          conVencimiento,
          diasAlerta: 30,
          orden: i + 1,
          actualizadoEn: momento,
        })
        .returning();
      if (!fila) throw new Error("tipo de documento");
      tipoDocIds[codigo] = fila.id;
    }

    await tx.insert(t.reglasChofer).values([
      // Licencia tipo E para carga de más de 3,5 t; E1 si la carga es peligrosa (ANT).
      { licenciaMinima: "E", documentosRequeridos: [], actualizadoEn: momento },
      { claseCarga: "PELIGROSA", licenciaMinima: "E1", documentosRequeridos: [], actualizadoEn: momento },
    ]);

    // ---------- Transportistas, unidades y choferes ----------
    const [propia] = await tx
      .insert(t.transportistas)
      .values({
        tipo: "PROPIO",
        razonSocial: "Bolivariana de Transportes de Carga Transbolivariana C.A.",
        estado: "APROBADO",
        actualizadoEn: momento,
      })
      .returning();
    const [provizcaino] = await tx
      .insert(t.transportistas)
      .values({
        tipo: "TERCERO",
        razonSocial: "Provizcaino S.A.",
        ruc: "0490000000001",
        estado: "EN_CALIFICACION",
        actualizadoEn: momento,
      })
      .returning();
    if (!propia || !provizcaino) throw new Error("transportistas");

    const [abc] = await tx
      .insert(t.unidades)
      .values({
        placaTracto: "ABC-1234",
        placaRemolque: "RTA-5678",
        marca: "Volvo",
        modelo: "FH",
        paisMatricula: "Ecuador",
        remolqueTipo: "Semirremolque furgón",
        remolquePais: "Ecuador",
        tipoVehiculoId: furgon.id,
        transportistaId: propia.id,
        capacidadKg: "29500.00",
        volumenM3: "44.85",
        habilitacionCan: "CHEC-100001",
        gps: "ACTIVO",
        actualizadoEn: momento,
      })
      .returning();
    await tx.insert(t.unidades).values([
      { placaTracto: "PBQ8977", transportistaId: propia.id, actualizadoEn: momento },
      {
        placaTracto: "HBY0506",
        placaRemolque: "CR0208",
        marca: "Kenworth",
        anio: "1998",
        paisMatricula: "Ecuador",
        remolqueMarca: "Rempoz",
        remolqueAnio: "1993",
        transportistaId: provizcaino.id,
        habilitacionCan: "CHEC-264124",
        actualizadoEn: momento,
      },
      {
        placaTracto: "IAI0656",
        placaRemolque: "CR0625",
        marca: "Freightliner",
        anio: "2008",
        paisMatricula: "Ecuador",
        remolqueMarca: "Remvin",
        remolqueAnio: "2009",
        transportistaId: provizcaino.id,
        habilitacionCan: "CHEC-214623",
        actualizadoEn: momento,
      },
      {
        placaTracto: "POR0614",
        placaRemolque: "CR0448",
        marca: "Kenworth",
        anio: "2006",
        paisMatricula: "Ecuador",
        remolqueMarca: "Rempoz",
        remolqueAnio: "2005",
        transportistaId: provizcaino.id,
        habilitacionCan: "CHEC-201123",
        actualizadoEn: momento,
      },
    ]);
    if (!abc) throw new Error("unidad");

    const [carlos] = await tx
      .insert(t.choferes)
      .values({
        nombre: "Carlos Rodríguez Gómez",
        documento: "1712345675",
        nacionalidad: "Ecuatoriana",
        licenciaNumero: "E-1234567",
        licenciaCategoria: "E",
        licenciaPais: "Ecuador",
        tipoDocumento: "CEDULA",
        telefono: "0987654321",
        transportistaId: propia.id,
        actualizadoEn: momento,
      })
      .returning();
    const [miguel] = await tx
      .insert(t.choferes)
      .values({
        nombre: "Miguel Ángel Rivera Guapulema",
        documento: "0400791281",
        nacionalidad: "Ecuatoriana",
        licenciaNumero: "0400791281",
        transportistaId: provizcaino.id,
        actualizadoEn: momento,
      })
      .returning();
    await tx.insert(t.choferes).values([
      {
        nombre: "Lenin Emilio Valenzuela Enríquez",
        documento: "0401279716",
        nacionalidad: "Ecuatoriana",
        licenciaNumero: "0401279716",
        transportistaId: provizcaino.id,
        actualizadoEn: momento,
      },
      {
        nombre: "Edwin Steven Cuamacas Pozo",
        documento: "0402081970",
        nacionalidad: "Ecuatoriana",
        licenciaNumero: "0402081970",
        transportistaId: provizcaino.id,
        actualizadoEn: momento,
      },
    ]);
    if (!carlos || !miguel) throw new Error("choferes");

    // Flota propia con documentos al día; algunos entran en la ventana de alerta para el tablero.
    const docs: (typeof t.documentos.$inferInsert)[] = [];
    const vencimientosUnidad: Record<string, number | null> = {
      MATRICULA: 25,
      REVISION_TECNICA: 200,
      PERMISO_OPERACION_UNIDAD: 300,
      POLIZA_UNIDAD: 20,
      HABILITACION_CAN: 330,
      COR_MTOP: 250,
      GPS: null,
      BOTON_PANICO: null,
    };
    for (const [codigo, dias] of Object.entries(vencimientosUnidad)) {
      docs.push({
        tipoDocumentoId: tipoDocIds[codigo] as number,
        unidadId: abc.id,
        numero: codigo === "HABILITACION_CAN" ? "CHEC-100001" : null,
        vence: dias == null ? null : en(dias),
        actualizadoEn: momento,
      });
    }
    for (const codigo of [
      "CEDULA",
      "LICENCIA",
      "CERT_MEDICO",
      "CREDENCIAL",
      "IESS",
      "PERMISO_INTERNACIONAL",
      "BASC",
      "SEGURIDAD_VIAL",
      "COMPROMISO_SEGURIDAD",
    ]) {
      const sinVence = codigo === "IESS";
      docs.push({
        tipoDocumentoId: tipoDocIds[codigo] as number,
        choferId: carlos.id,
        numero: codigo === "LICENCIA" ? "E-1234567" : null,
        vence: sinVence ? null : en(codigo === "LICENCIA" ? 400 : 180),
        actualizadoEn: momento,
      });
    }
    docs.push({
      tipoDocumentoId: tipoDocIds.LICENCIA as number,
      choferId: miguel.id,
      numero: "0400791281",
      vence: en(10),
      actualizadoEn: momento,
    });
    docs.push({
      tipoDocumentoId: tipoDocIds.PERMISO_OPERACION as number,
      transportistaId: provizcaino.id,
      numero: "PO-2026-118",
      vence: en(60),
      actualizadoEn: momento,
    });
    await tx.insert(t.documentos).values(docs);

    // ---------- Clientes ----------
    const [herrapartes] = await tx
      .insert(t.clientes)
      .values({
        razonSocial: "Importaciones Herrapartes S.A.S",
        identificacion: "9005984082",
        direccion: "Carrera 3 Norte # 40N-48, Barrio Popular",
        telefono: "3016806091",
        correo: "ventas@herrapartes.com",
        estado: "REGISTRADO",
        creadoEn: momento,
      })
      .returning();
    await tx.insert(t.clientes).values([
      {
        razonSocial: "Novopan del Ecuador S.A.",
        identificacion: "1790000000001",
        estado: "REGISTRADO",
        creadoEn: momento,
      },
      {
        razonSocial: "Landco Constructors S.A",
        identificacion: "0990000000001",
        estado: "REGISTRADO",
        creadoEn: momento,
      },
    ]);
    // Los clientes de ejemplo tienen autorizado el crédito del catálogo (lo carga la migración 0014).
    const credito = (await tx.select().from(t.condicionesPago)).filter((c) => c.dias > 0).map((c) => c.id);
    await tx.update(t.clientes).set({ condicionesPagoIds: credito });
    if (!herrapartes) throw new Error("cliente");

    // ---------- Expediente de ejemplo ----------
    if (opciones.conEjemplo) {
      const numero = `EXP-${anio(fecha)}-0001`;
      await tx.insert(t.secuencias).values({ clave: `EXP-${anio(fecha)}`, ultimo: 1 });
      const [exp] = await tx
        .insert(t.expedientes)
        .values({
          numero,
          estado: "SOLICITADO",
          abiertoEn: momento,
          creadoPor: usuarioIds[1] as number,
          actualizadoEn: momento,
        })
        .returning();
      if (!exp) throw new Error("expediente");
      await tx.insert(t.solicitudes).values({
        expedienteId: exp.id,
        clienteId: herrapartes.id,
        canal: "CORREO",
        servicio: "INTERNACIONAL",
        origenId: lugar("Manta"),
        origen: "Manta, Ecuador",
        destinoId: lugar("Cali"),
        destino: "Cali, Colombia",
        exportador: "PTKDEL Ecuador S.A",
        direccionCargue: "Av. 113, calle Oliva Miranda y calle 48, Multibodegas, ofic. 3, 6, 7 y 8, Barrio Centenario",
        direccionEntrega: "Carrera 3 Norte # 40N-48, Barrio Popular, Cali",
        fechaCargue: en(15),
        tipoCarga: "Pegamentos varios",
        claseCarga: "FRAGIL",
        pesoKg: "2743.39",
        volumenM3: "42",
        bultos: "138 cajas",
        valorMercancia: "49905.14",
        condiciones: "Mercancía frágil. No apilar más de 3 niveles.",
        actualizadoPor: usuarioIds[1],
        actualizadoEn: momento,
      });
    }
  });
  return true;
}
