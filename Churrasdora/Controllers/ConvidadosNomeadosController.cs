using System;
using System.Collections.Generic;
using System.Linq;
using System.Security.Claims;
using System.Threading.Tasks;
using Microsoft.AspNetCore.Authorization;
using Microsoft.AspNetCore.Mvc;
using Churrasdora.Business.Enums;
using Churrasdora.Business.Models;
using Churrasdora.Business.Services;
using Churrasdora.Interfaces.Repositorio;

namespace Churrasdora.Controllers
{
    [ApiController]
    [Route("api/churrasco/{churrascoId:guid}/convidados")]
    [Authorize]
    [ExigirAcessoChurrasco(AcessoChurrasco.Editor, "churrascoId")]
    public class ConvidadosNomeadosController : ControllerBase
    {
        private const string NaoEncontrado = "Churrasco não encontrado ou não pertence a você.";

        private readonly IConvidadoNomeadoRepository _repositorio;
        private readonly AcessoChurrascoService _acesso;
        private readonly ILogger<ConvidadosNomeadosController> _logger;

        public ConvidadosNomeadosController(IConvidadoNomeadoRepository repositorio, AcessoChurrascoService acesso, ILogger<ConvidadosNomeadosController> logger)
        {
            _repositorio = repositorio;
            _acesso = acesso;
            _logger = logger;
        }

        private string? UserId => AcessoChurrascoService.DonoAutorizado(HttpContext);

        private static bool NaoBebe(TipoConvidado tipo, bool marcado) => ConvidadoNomeadoDto.NaoBebe(tipo, marcado);

        private static object Dto(ConvidadoNomeado c) => ConvidadoNomeadoDto.De(c);

        [HttpGet]
        public async Task<IActionResult> Listar(Guid churrascoId)
        {
            try
            {
                if (UserId == null || await _repositorio.ObterChavesDosItensAsync(churrascoId, UserId) == null)
                    return NotFound(new { mensagem = NaoEncontrado });

                var convidados = await _repositorio.ListarAsync(churrascoId);
                return Ok(convidados.Select(Dto));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao listar convidados do churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro ao carregar os convidados." });
            }
        }

        [HttpPost]
        public async Task<IActionResult> Adicionar(Guid churrascoId, [FromBody] DadosConvidado dados)
        {
            try
            {
                var chaves = UserId == null ? null : await _repositorio.ObterChavesDosItensAsync(churrascoId, UserId);
                if (chaves == null) return NotFound(new { mensagem = NaoEncontrado });

                var leva = new List<string>();
                var levaDetalhes = new List<string>();
                double? valorPago = null;
                var ajuda = 0.0;
                string? motivo = null;
                var erro = ConvidadoNomeadoValidacao.ValidarNome(dados.Nome, out var nome)
                    ?? ConvidadoNomeadoValidacao.ValidarTipo(dados.Tipo)
                    ?? ConvidadoNomeadoValidacao.ValidarPorcao(dados.Porcao)
                    ?? ConvidadoNomeadoValidacao.ValidarMotivo(dados.NaoPaga, dados.MotivoNaoPaga, out motivo)
                    ?? ConvidadoNomeadoValidacao.ValidarValores(dados.JaPagou, dados.ValorPago, dados.Ajuda, out valorPago, out ajuda)
                    ?? ConvidadoNomeadoValidacao.ValidarLeva(dados.Leva, chaves, out leva)
                    ?? LevaDetalhes.Validar(dados.LevaDetalhes, leva, out levaDetalhes);
                if (erro != null) return BadRequest(new { mensagem = erro });

                if (await _repositorio.ContarAsync(churrascoId) >= ConvidadoNomeadoValidacao.LimiteConvidados)
                    return BadRequest(new { mensagem = $"A lista aceita no máximo {ConvidadoNomeadoValidacao.LimiteConvidados} convidados." });

                var convidado = new ConvidadoNomeado
                {
                    ResultadoId = churrascoId,
                    Nome = nome,
                    Tipo = dados.Tipo,
                    Porcao = dados.Porcao ?? PorcaoConvidado.Media,
                    NaoBebeAlcool = NaoBebe(dados.Tipo, dados.NaoBebeAlcool),
                    NaoComeCarne = dados.NaoComeCarne,
                    ConfirmouPresenca = dados.ConfirmouPresenca,
                    JaPagou = dados.JaPagou,
                    NaoPaga = dados.NaoPaga,
                    MotivoNaoPaga = motivo,
                    PagaManual = dados.PagaManual ?? false,
                    ValorPago = valorPago,
                    Ajuda = ajuda,
                    Leva = leva,
                    LevaDetalhes = levaDetalhes
                };
                await _repositorio.AdicionarAsync(new[] { convidado });
                return Ok(Dto(convidado));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao adicionar convidado ao churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpPost("lote")]
        public async Task<IActionResult> AdicionarEmLote(Guid churrascoId, [FromBody] DadosConvidadosEmLote dados)
        {
            try
            {
                if (UserId == null || await _repositorio.ObterChavesDosItensAsync(churrascoId, UserId) == null)
                    return NotFound(new { mensagem = NaoEncontrado });

                var erroTipo = ConvidadoNomeadoValidacao.ValidarTipo(dados.Tipo);
                if (erroTipo != null) return BadRequest(new { mensagem = erroTipo });

                if (dados.Nomes == null || dados.Nomes.Count > ConvidadoNomeadoValidacao.LimiteConvidados)
                    return BadRequest(new { mensagem = $"Envie de 1 a {ConvidadoNomeadoValidacao.LimiteConvidados} nomes por vez." });

                if (dados.Tipos != null && dados.Tipos.Count != dados.Nomes.Count)
                    return BadRequest(new { mensagem = "Envie um tipo para cada nome." });

                var nomes = new List<(string Nome, TipoConvidado Tipo)>();
                for (var i = 0; i < dados.Nomes.Count; i++)
                {
                    var bruto = dados.Nomes[i];
                    if (ConvidadoNomeadoValidacao.NormalizarNome(bruto) == null) continue;
                    var erro = ConvidadoNomeadoValidacao.ValidarNome(bruto, out var nome);
                    if (erro != null) return BadRequest(new { mensagem = erro });
                    var tipo = dados.Tipos?[i] ?? dados.Tipo;
                    var erroTipoNome = ConvidadoNomeadoValidacao.ValidarTipo(tipo);
                    if (erroTipoNome != null) return BadRequest(new { mensagem = erroTipoNome });
                    nomes.Add((nome, tipo));
                }
                if (nomes.Count == 0) return BadRequest(new { mensagem = "Informe pelo menos um nome." });

                var existentes = await _repositorio.ContarAsync(churrascoId);
                if (existentes + nomes.Count > ConvidadoNomeadoValidacao.LimiteConvidados)
                {
                    var cabem = Math.Max(0, ConvidadoNomeadoValidacao.LimiteConvidados - existentes);
                    return BadRequest(new { mensagem = $"A lista aceita no máximo {ConvidadoNomeadoValidacao.LimiteConvidados} convidados (cabem mais {cabem})." });
                }

                var agora = DateTime.UtcNow;
                var novos = nomes.Select((item, i) => new ConvidadoNomeado
                {
                    ResultadoId = churrascoId,
                    Nome = item.Nome,
                    Tipo = item.Tipo,
                    NaoBebeAlcool = NaoBebe(item.Tipo, dados.NaoBebeAlcool),
                    NaoComeCarne = dados.NaoComeCarne,
                    DataCriacao = agora.AddMilliseconds(i)
                }).ToList();
                await _repositorio.AdicionarAsync(novos);
                return Ok(novos.Select(Dto));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao adicionar convidados em lote ao churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        // "Repetir churrasco": traz as pessoas de outro churrasco. Presença, pagamento e o que cada um leva começam do zero.
        [HttpPost("copiar")]
        public async Task<IActionResult> Copiar(Guid churrascoId, [FromBody] DadosCopiarConvidados dados)
        {
            try
            {
                if (UserId == null || await _repositorio.ObterChavesDosItensAsync(churrascoId, UserId) == null)
                    return NotFound(new { mensagem = NaoEncontrado });

                // A origem tem de ser de quem está pedindo: um editor convidado não pode ler outros churrascos do dono.
                var quemPede = User.FindFirstValue(ClaimTypes.NameIdentifier);
                if (quemPede == null || await _repositorio.ObterChavesDosItensAsync(dados.De, quemPede) == null)
                    return NotFound(new { mensagem = NaoEncontrado });

                return await _acesso.ComTravaDeEdicaoAsync<IActionResult>(churrascoId, async () =>
                {
                    if (await _repositorio.ContarAsync(churrascoId) > 0)
                        return BadRequest(new { mensagem = "Este churrasco já tem convidados." });

                    var agora = DateTime.UtcNow;
                    var novos = (await _repositorio.ListarAsync(dados.De)).Select((c, i) => new ConvidadoNomeado
                    {
                        ResultadoId = churrascoId,
                        Nome = c.Nome,
                        Tipo = c.Tipo,
                        Porcao = c.Porcao,
                        NaoBebeAlcool = c.NaoBebeAlcool,
                        NaoComeCarne = c.NaoComeCarne,
                        DataCriacao = agora.AddMilliseconds(i)
                    }).ToList();
                    if (novos.Count > 0) await _repositorio.AdicionarAsync(novos);
                    return Ok(novos.Select(Dto));
                });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao copiar convidados para o churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpPut("{convidadoId:guid}")]
        public async Task<IActionResult> Atualizar(Guid churrascoId, Guid convidadoId, [FromBody] DadosConvidado dados)
        {
            try
            {
                var chaves = UserId == null ? null : await _repositorio.ObterChavesDosItensAsync(churrascoId, UserId);
                if (chaves == null) return NotFound(new { mensagem = NaoEncontrado });

                var convidado = await _repositorio.ObterAsync(convidadoId, churrascoId);
                if (convidado == null) return NotFound(new { mensagem = "Convidado não encontrado." });

                var leva = new List<string>();
                var levaDetalhes = new List<string>();
                double? valorPago = null;
                var ajuda = 0.0;
                string? motivo = null;
                var erro = ConvidadoNomeadoValidacao.ValidarNome(dados.Nome, out var nome)
                    ?? ConvidadoNomeadoValidacao.ValidarTipo(dados.Tipo)
                    ?? ConvidadoNomeadoValidacao.ValidarPorcao(dados.Porcao)
                    ?? ConvidadoNomeadoValidacao.ValidarMotivo(dados.NaoPaga, dados.MotivoNaoPaga, out motivo)
                    ?? ConvidadoNomeadoValidacao.ValidarValores(dados.JaPagou, dados.ValorPago, dados.Ajuda, out valorPago, out ajuda)
                    ?? ConvidadoNomeadoValidacao.ValidarLeva(dados.Leva, chaves, out leva)
                    ?? LevaDetalhes.Validar(dados.LevaDetalhes, leva, out levaDetalhes);
                if (erro != null) return BadRequest(new { mensagem = erro });

                convidado.Nome = nome;
                convidado.Tipo = dados.Tipo;
                convidado.Porcao = dados.Porcao ?? convidado.Porcao;
                convidado.NaoBebeAlcool = NaoBebe(dados.Tipo, dados.NaoBebeAlcool);
                convidado.NaoComeCarne = dados.NaoComeCarne;
                convidado.ConfirmouPresenca = dados.ConfirmouPresenca;
                convidado.JaPagou = dados.JaPagou;
                convidado.NaoPaga = dados.NaoPaga;
                convidado.MotivoNaoPaga = motivo;
                convidado.PagaManual = dados.PagaManual ?? convidado.PagaManual;
                convidado.ValorPago = valorPago;
                convidado.Ajuda = ajuda;
                convidado.Leva = leva;
                convidado.LevaDetalhes = dados.LevaDetalhes == null ? LevaDetalhes.Manter(convidado.LevaDetalhes, leva) : levaDetalhes;
                await _repositorio.SalvarAsync();
                return Ok(Dto(convidado));
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao atualizar convidado {ConvidadoId}", convidadoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpDelete("{convidadoId:guid}")]
        public async Task<IActionResult> Remover(Guid churrascoId, Guid convidadoId)
        {
            try
            {
                if (UserId == null || await _repositorio.ObterChavesDosItensAsync(churrascoId, UserId) == null)
                    return NotFound(new { mensagem = NaoEncontrado });

                var convidado = await _repositorio.ObterAsync(convidadoId, churrascoId);
                if (convidado == null) return NotFound(new { mensagem = "Convidado não encontrado." });

                await _repositorio.RemoverAsync(convidado);
                return Ok(new { mensagem = "Removido." });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao remover convidado {ConvidadoId}", convidadoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }

        [HttpDelete]
        public async Task<IActionResult> RemoverTodos(Guid churrascoId)
        {
            try
            {
                if (UserId == null || await _repositorio.ObterChavesDosItensAsync(churrascoId, UserId) == null)
                    return NotFound(new { mensagem = NaoEncontrado });

                var removidos = await _repositorio.RemoverTodosAsync(churrascoId);
                return Ok(new { removidos });
            }
            catch (Exception ex)
            {
                _logger.LogError(ex, "Erro ao limpar convidados do churrasco {Id}", churrascoId);
                return StatusCode(500, new { mensagem = "Erro interno no servidor." });
            }
        }
    }
}
