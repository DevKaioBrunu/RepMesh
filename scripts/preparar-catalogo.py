#!/usr/bin/env python3
"""Produz um lote local a partir de decisões explícitas; não envia dados ao banco."""
import argparse
import json
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent

def main():
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument('--catalogo', type=Path, required=True, help='JSON gerado por auditar-catalogo.py')
    p.add_argument('--decisoes', type=Path, required=True, help='lista revisada de decisões')
    p.add_argument('--saida', type=Path, required=True, help='arquivo JSON local fora do repositório')
    a = p.parse_args()
    out = a.saida.resolve()
    if out == ROOT or ROOT in out.parents:
        p.error('a saída deve ficar fora do repositório')
    source = json.loads(a.catalogo.read_text(encoding='utf-8'))
    decisions = json.loads(a.decisoes.read_text(encoding='utf-8'))
    if not isinstance(decisions, list) or not decisions:
        p.error('informe uma lista não vazia de decisões revisadas')
    curated = {r['ID']: r for r in source['exercicios']}
    expanded = {r['ID da fonte']: r for r in source['base_ampliada']}
    seen, selected_curated, selected_expanded = set(), set(), set()
    result = []
    for d in decisions:
        if not isinstance(d, dict) or d.get('dataset') not in ('exercicios', 'base_ampliada'):
            p.error('cada decisão deve indicar dataset válido')
        dataset, key = d['dataset'], d.get('id', '')
        evidence = d.get('rights_evidence', '')
        if not isinstance(evidence, str) or not evidence.strip() or d.get('reviewed') is not True:
            p.error('cada item precisa de revisão explícita e evidência de direitos')
        if (dataset, key) in seen:
            p.error('decisão duplicada')
        seen.add((dataset, key))
        rows = curated if dataset == 'exercicios' else expanded
        if key not in rows:
            p.error(f'ID desconhecido: {key}')
        row = rows[key]
        if dataset == 'exercicios':
            selected_curated.add(key)
            entry = dict(source='planilha_gs', external_id=key, name=row['Exercício'], muscle=row['Categoria'],
                         category=row['Categoria'], primary_focus=row['Foco muscular'], equipment=row['Equipamentos e apoios'],
                         equipment_items=row['equipamentos_individuais'], instructions=row['Movimento e finalidade'])
        else:
            selected_expanded.add(key)
            entry = dict(source='free_exercise_db', external_id=key, name=row['Nome original (inglês)'],
                         original_name=row['Nome original (inglês)'], muscle=row['Músculos principais'],
                         secondary_muscles=row['Músculos auxiliares'], modality=row['Modalidade'],
                         equipment=row['Equipamento na fonte'], equipment_items=[row['Equipamento na fonte']],
                         instructions='')
        entry['rights_evidence'] = evidence.strip()
        if d.get('action') == 'link':
            try:
                entry['existing_exercise_id'] = str(uuid.UUID(d['existing_exercise_id']))
            except (KeyError, ValueError, TypeError, AttributeError):
                p.error('associação exige UUID válido')
        elif d.get('action') != 'new':
            p.error('escolha explicitamente action new ou link')
        result.append(entry)
    overlap = [k for k in selected_expanded if expanded[k]['ID no catálogo'] in selected_curated]
    if overlap:
        p.error('as decisões incluem ambas as linhas de um vínculo declarado: ' + ', '.join(sorted(overlap)))
    out.parent.mkdir(parents=True, exist_ok=True)
    out.write_text(json.dumps(result, ensure_ascii=False, indent=2, sort_keys=True)+'\n', encoding='utf-8')
    print(f'{len(result)} decisões preparadas; {len(curated)+len(expanded)-len(seen)} linhas não selecionadas. Nenhum dado foi enviado ao banco.')

if __name__ == '__main__':
    main()
